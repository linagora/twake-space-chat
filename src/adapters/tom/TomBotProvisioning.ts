import { REQUEST_TIMEOUT_MS, retryAfterMs, wait } from '@/adapters/http'
import { type BotProvisioning } from '@/application/ports/BotProvisioning'
import { botOf, type MyBot, type MyBotAnswer } from '@/domain/bot'
import { isRecord, readText } from '@/domain/json'

import { tomRequest } from './tomRequest'

// ToM's 503 has no Retry-After: ToM already waits up to 12 s for the bot
// before it answers, so a short pause is enough
const RETRY_DELAY_MS = 2_500
// ponytail: past the last try the answer is null: the action stays hidden
// until a reload, or the activation fails and is offered again; with the
// wait of ToM, 8 tries last about 100 s
const MAX_ATTEMPTS = 8
const MY_BOT_PATH = '/_twake/v1/bots/me'
const MY_BOT_HOME_PATH = '/_twake/v1/bots/me/home'
const MY_BOT_RECOVER_PATH = '/_twake/v1/bots/me/recover'
/** The 422 of ToM while the identity of the bot waits for its owner. */
const RECOVERY_NEEDED = 'M_BOT_RECOVERY_NEEDED'
/** The 404 of ToM's read while the user has no assistant. */
const NOT_ACTIVATED = 'M_BOT_NOT_FOUND'

interface RetryTiming {
  requestTimeoutMs: number
  /** The pause before the next try when ToM gives no Retry-After. */
  retryDelayMs: number
  /** The tries of one request at most, the first one included. */
  maxAttempts: number
}

interface Answered<T> {
  kind: 'answer'
  value: T
}

/**
 * Why a request is tried again: the bot is not ready yet (503, or no answer
 * in time), or ToM could not reach what is behind it (502), tried once more.
 */
interface Retry {
  kind: 'not_ready' | 'bad_gateway'
  retryAfterMs: number | null
}

type Attempt<T> = Answered<T> | Retry

type Sent = Response | 'timed_out' | 'failed'

/**
 * The assistant of the user from ToM (DECISION.md D27, D98), with the Matrix
 * access token: `GET /_twake/v1/bots/me` reads the bot and `POST` creates it
 * if needed, both answering `{ userId, deviceId, masterKey }`. The read
 * answers 404 `M_BOT_NOT_FOUND` while the user has none (`not_activated`).
 * ToM answers 503 while the bot is not ready: the request is tried again
 * after the Retry-After of the answer, or 2.5 s, 8 times at most; a 502 once
 * more. Once ToM gave the bot, it is not asked again until `forgetMyBot` (the
 * keys of the bot changed). Another 404 (bots disabled), a 422 (no assistant
 * for this user) or any other answer gives null.
 * A 422 `M_BOT_RECOVERY_NEEDED` says the agent lost the identity of the bot:
 * `saveRecovery` asks for it back, and ToM answers the same 422 until the
 * agent has it again, which counts as not ready then.
 * The creation carries the timezone of the browser: ToM gives it to the
 * agent, whose clock and reminders follow it.
 */
export class TomBotProvisioning implements BotProvisioning {
  readonly #baseUrl: string
  readonly #getAuthorizationHeader: () => string
  readonly #timing: RetryTiming
  /** The request in flight, then the bot ToM gave. */
  #myBot: Promise<MyBotAnswer> | null = null
  /** The home rooms sent, in flight or recorded by ToM. */
  readonly #homeRooms = new Map<string, Promise<void>>()
  #recovering = false

  constructor(
    baseUrl: string,
    getAuthorizationHeader: () => string,
    timing: RetryTiming = {
      requestTimeoutMs: REQUEST_TIMEOUT_MS,
      retryDelayMs: RETRY_DELAY_MS,
      maxAttempts: MAX_ATTEMPTS
    }
  ) {
    this.#baseUrl = baseUrl
    this.#getAuthorizationHeader = getAuthorizationHeader
    this.#timing = timing
  }

  fetchMyBot(): Promise<MyBotAnswer> {
    // The screens that ask at the same time share one request
    this.#myBot ??= this.#askForMyBot('GET')
    return this.#myBot
  }

  ensureMyBot(): Promise<MyBotAnswer> {
    this.#myBot = this.#askForMyBot('POST')
    return this.#myBot
  }

  forgetMyBot(): void {
    this.#myBot = null
  }

  /** `POST /_twake/v1/bots/me/recover`: ToM queues it at the agent (202). */
  async saveRecovery(): Promise<boolean> {
    const sent = await this.#post(MY_BOT_RECOVER_PATH, undefined)
    this.#recovering = typeof sent !== 'string' && sent.ok
    return this.#recovering
  }

  /**
   * `POST /_twake/v1/bots/me/home`: ToM writes it in the profile of the bot,
   * once the bot has joined the room (503 until then). A room ToM recorded
   * is not sent again.
   */
  saveHomeRoom(roomId: string): Promise<void> {
    const saving = this.#homeRooms.get(roomId) ?? this.#sendHomeRoom(roomId)
    this.#homeRooms.set(roomId, saving)
    return saving
  }

  async #askForMyBot(method: 'GET' | 'POST'): Promise<MyBotAnswer> {
    const answer = await this.#retrying(() => this.#requestMyBot(method), null)
    // Without a bot (a refusal, an error, a recovery), a later call asks again
    if (botOf(answer) === null) this.#myBot = null
    return answer
  }

  async #sendHomeRoom(roomId: string): Promise<void> {
    const isSaved = await this.#retrying(() => this.#requestHome(roomId), false)
    // The home channel stays the former one: Hermes still answers
    if (!isSaved) this.#homeRooms.delete(roomId)
  }

  async #requestMyBot(method: 'GET' | 'POST'): Promise<Attempt<MyBotAnswer>> {
    const sent = await this.#send(
      method,
      MY_BOT_PATH,
      method === 'POST'
        ? { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }
        : undefined
    )
    const retry = retryOf(sent)
    if (retry) return retry
    if (typeof sent === 'string') return { kind: 'answer', value: null }
    if (sent.status === 404 && (await errcodeOf(sent)) === NOT_ACTIVATED) {
      return { kind: 'answer', value: 'not_activated' }
    }
    if (sent.status === 422 && (await errcodeOf(sent)) === RECOVERY_NEEDED) {
      return this.#recovering
        ? {
            kind: 'not_ready',
            retryAfterMs: retryAfterMs(sent.headers.get('retry-after'))
          }
        : { kind: 'answer', value: 'recovery_needed' }
    }
    if (!sent.ok) return { kind: 'answer', value: null }
    this.#recovering = false
    const body: unknown = await sent.json().catch(() => null)
    return { kind: 'answer', value: parseMyBot(body) }
  }

  async #requestHome(roomId: string): Promise<Attempt<boolean>> {
    const sent = await this.#post(MY_BOT_HOME_PATH, { room_id: roomId })
    return (
      retryOf(sent) ?? {
        kind: 'answer',
        value: typeof sent !== 'string' && sent.ok
      }
    )
  }

  /** The value of the request, tried again as ToM asks; `fallback` past it. */
  async #retrying<T>(
    request: () => Promise<Attempt<T>>,
    fallback: T
  ): Promise<T> {
    let hasRetriedBadGateway = false
    for (let attempt = 1; ; attempt += 1) {
      const result = await request()
      if (result.kind === 'answer') return result.value
      if (attempt >= this.#timing.maxAttempts) return fallback
      if (result.kind === 'bad_gateway') {
        if (hasRetriedBadGateway) return fallback
        hasRetriedBadGateway = true
      }
      await wait(result.retryAfterMs ?? this.#timing.retryDelayMs)
    }
  }

  #post(path: string, body: unknown): Promise<Sent> {
    return this.#send('POST', path, body)
  }

  async #send(
    method: 'GET' | 'POST',
    path: string,
    body: unknown
  ): Promise<Sent> {
    try {
      return await tomRequest(
        this.#baseUrl,
        this.#getAuthorizationHeader,
        path,
        { method, body, timeoutMs: this.#timing.requestTimeoutMs }
      )
    } catch (error) {
      return (error as { name?: unknown } | null)?.name === 'TimeoutError'
        ? 'timed_out'
        : 'failed'
    }
  }
}

/** Why to send the request again; null when its answer is the last one. */
function retryOf(sent: Sent): Retry | null {
  if (sent === 'timed_out') return { kind: 'not_ready', retryAfterMs: null }
  if (sent === 'failed') return null
  if (sent.status === 503) {
    return {
      kind: 'not_ready',
      retryAfterMs: retryAfterMs(sent.headers.get('retry-after'))
    }
  }
  if (sent.status === 502) {
    return {
      kind: 'bad_gateway',
      retryAfterMs: retryAfterMs(sent.headers.get('retry-after'))
    }
  }
  return null
}

function parseMyBot(body: unknown): MyBot | null {
  if (!isRecord(body)) return null
  const userId = readText(body, 'userId')
  const deviceId = readText(body, 'deviceId')
  const masterKey = readText(body, 'masterKey')
  return userId && deviceId && masterKey
    ? { userId, deviceId, masterKey }
    : null
}

async function errcodeOf(response: Response): Promise<unknown> {
  const body = (await response.json().catch(() => null)) as {
    errcode?: unknown
  } | null
  return body?.errcode
}
