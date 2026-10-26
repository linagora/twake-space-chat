import { type OpenIdFetch } from '@/adapters/OpenIdFetch'
import { REQUEST_TIMEOUT_MS, retryAfterMs, wait } from '@/adapters/http'
import { type BotProvisioning } from '@/application/ports/BotProvisioning'
import { botOf, type MyBot, type MyBotAnswer } from '@/domain/bot'
import { isRecord, readText } from '@/domain/json'

// The side service sends a Retry-After with its 503 and its 429; the pause
// when a request timed out, or a 409 `not a member` has none
const RETRY_DELAY_MS = 5_000
// A longer Retry-After would keep the screen waiting past any use
const MAX_RETRY_AFTER_MS = 30_000
// ponytail: past the last try the answer is null: the action stays hidden
// until a reload, or the activation fails and is offered again; with the
// 5 s of the side service, 12 tries last about a minute
const MAX_ATTEMPTS = 12
/** The 409 while the identity of the assistant waits for its owner. */
const RECOVERY_NEEDED = 'recovery_needed'
/** The 404 while the user has no assistant. */
const NOT_ACTIVATED = 'no assistant'
/** The 409 of the home while the assistant has not joined the room yet. */
const NOT_A_MEMBER = 'not a member'

interface RetryTiming {
  requestTimeoutMs: number
  /** The pause before the next try when the answer gives no Retry-After. */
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
 * in time), too many requests (429), or the side service got no answer of the
 * harness it could use (502), tried once more.
 */
interface Retry {
  kind: 'not_ready' | 'bad_gateway'
  retryAfterMs: number | null
}

type Attempt<T> = Answered<T> | Retry

type Sent = Response | 'timed_out' | 'failed'

/**
 * The assistant of the user from the harness (DECISION.md D27, D98), through
 * `/assistants/me` of the side service, which relays to the harness, with an
 * OpenID token of the user: `GET` reads the bot and `PUT` creates it if
 * needed, both answering `{ userId, deviceId, masterKey }`. The read answers
 * 404 `no assistant` while the user has none (`not_activated`). A 503 says
 * the bot is not ready, a 429 too many requests: the request is tried again
 * after the Retry-After of the answer, or 5 s, 12 times at most; a 502 once
 * more. Once the harness gave the bot, it is not asked again until
 * `forgetMyBot` (the keys of the bot changed). Any other answer gives null.
 * A 409 `recovery_needed` says the agent lost the identity of the bot:
 * `saveRecovery` asks for it back, and the harness answers the same 409 until
 * the agent has it again, which counts as not ready then.
 * The creation carries the timezone of the browser, for the agent whose
 * clock and reminders follow it.
 */
export class SideServiceBotProvisioning implements BotProvisioning {
  readonly #url: string
  readonly #openId: OpenIdFetch
  readonly #timing: RetryTiming
  /** The request in flight, then the bot the harness gave. */
  #myBot: Promise<MyBotAnswer> | null = null
  /** The home rooms sent, in flight or recorded by the harness. */
  readonly #homeRooms = new Map<string, Promise<void>>()
  #recovering = false

  constructor(
    baseUrl: string,
    openId: OpenIdFetch,
    timing: RetryTiming = {
      requestTimeoutMs: REQUEST_TIMEOUT_MS,
      retryDelayMs: RETRY_DELAY_MS,
      maxAttempts: MAX_ATTEMPTS
    }
  ) {
    this.#url = `${baseUrl}/assistants/me`
    this.#openId = openId
    this.#timing = timing
  }

  fetchMyBot(): Promise<MyBotAnswer> {
    // The screens that ask at the same time share one request
    this.#myBot ??= this.#askForMyBot('GET')
    return this.#myBot
  }

  ensureMyBot(): Promise<MyBotAnswer> {
    this.#myBot = this.#askForMyBot('PUT')
    return this.#myBot
  }

  forgetMyBot(): void {
    this.#myBot = null
  }

  /** `POST …/recover`: the harness queues it at the agent (202). */
  async saveRecovery(): Promise<boolean> {
    const sent = await this.#send('POST', '/recover', undefined)
    this.#recovering = typeof sent !== 'string' && sent.ok
    return this.#recovering
  }

  /**
   * `PUT …/home`: the harness records it for the bot, once the bot has
   * joined the room (409 until then). A room the harness recorded is not
   * sent again.
   */
  saveHomeRoom(roomId: string): Promise<void> {
    const saving = this.#homeRooms.get(roomId) ?? this.#sendHomeRoom(roomId)
    this.#homeRooms.set(roomId, saving)
    return saving
  }

  async #askForMyBot(method: 'GET' | 'PUT'): Promise<MyBotAnswer> {
    const answer = await this.#retrying(() => this.#requestMyBot(method), null)
    // Without a bot (a refusal, an error, a recovery), a later call asks again
    if (botOf(answer) === null) this.#myBot = null
    return answer
  }

  async #sendHomeRoom(roomId: string): Promise<void> {
    const isSaved = await this.#retrying(() => this.#requestHome(roomId), false)
    // The home channel stays the former one
    if (!isSaved) this.#homeRooms.delete(roomId)
  }

  async #requestMyBot(method: 'GET' | 'PUT'): Promise<Attempt<MyBotAnswer>> {
    const sent = await this.#send(
      method,
      '',
      method === 'PUT'
        ? { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }
        : undefined
    )
    const retry = retryOf(sent)
    if (retry) return retry
    if (typeof sent === 'string') return { kind: 'answer', value: null }
    if (sent.status === 404 && (await errorOf(sent)) === NOT_ACTIVATED) {
      return { kind: 'answer', value: 'not_activated' }
    }
    if (sent.status === 409 && (await errorOf(sent)) === RECOVERY_NEEDED) {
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
    const sent = await this.#send('PUT', '/home', { roomId })
    const retry = retryOf(sent)
    if (retry) return retry
    if (typeof sent === 'string') return { kind: 'answer', value: false }
    if (sent.status === 409 && (await errorOf(sent)) === NOT_A_MEMBER) {
      return { kind: 'not_ready', retryAfterMs: null }
    }
    return { kind: 'answer', value: sent.ok }
  }

  /** The value of the request, tried again as asked; `fallback` past it. */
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
      await wait(
        Math.min(
          result.retryAfterMs ?? this.#timing.retryDelayMs,
          MAX_RETRY_AFTER_MS
        )
      )
    }
  }

  async #send(
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    body: unknown
  ): Promise<Sent> {
    try {
      return await this.#openId.fetch(this.#url + path, {
        method,
        body,
        timeoutMs: this.#timing.requestTimeoutMs
      })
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
  if (sent.status === 503 || sent.status === 429) {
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

async function errorOf(response: Response): Promise<unknown> {
  const body = (await response.json().catch(() => null)) as {
    error?: unknown
  } | null
  return body?.error
}
