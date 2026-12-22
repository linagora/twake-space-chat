import { type OpenIdFetch } from '@/adapters/OpenIdFetch'
import { REQUEST_TIMEOUT_MS, retryAfterMs, wait } from '@/adapters/http'
import { type BotProvisioning } from '@/application/ports/BotProvisioning'
import { botOf, type MyBot, type MyBotAnswer } from '@/domain/bot'
import { isRecord, readText } from '@/domain/json'

const RETRY_DELAY_MS = 5_000
const MAX_RETRY_AFTER_MS = 30_000
const MAX_ATTEMPTS = 12
const RECOVERY_NEEDED = 'recovery_needed'
const NOT_ACTIVATED = 'no assistant'
const NOT_A_MEMBER = 'not a member'

interface RetryTiming {
  requestTimeoutMs: number
  retryDelayMs: number
  maxAttempts: number
}

interface Answered<T> {
  kind: 'answer'
  value: T
}

interface Retry {
  kind: 'not_ready' | 'bad_gateway'
  retryAfterMs: number | null
}

type Attempt<T> = Answered<T> | Retry

type Sent = Response | 'timed_out' | 'failed'

export class SideServiceBotProvisioning implements BotProvisioning {
  readonly #url: string
  readonly #openId: OpenIdFetch
  readonly #timing: RetryTiming
  #myBot: Promise<MyBotAnswer> | null = null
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

  async saveRecovery(): Promise<boolean> {
    const sent = await this.#send('POST', '/recover', undefined)
    this.#recovering = typeof sent !== 'string' && sent.ok
    return this.#recovering
  }

  saveHomeRoom(roomId: string): Promise<void> {
    const saving = this.#homeRooms.get(roomId) ?? this.#sendHomeRoom(roomId)
    this.#homeRooms.set(roomId, saving)
    return saving
  }

  async #askForMyBot(method: 'GET' | 'PUT'): Promise<MyBotAnswer> {
    const answer = await this.#retrying(() => this.#requestMyBot(method), null)
    if (botOf(answer) === null) this.#myBot = null
    return answer
  }

  async #sendHomeRoom(roomId: string): Promise<void> {
    const isSaved = await this.#retrying(() => this.#requestHome(roomId), false)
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
