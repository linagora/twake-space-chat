import { type BotProvisioning } from '@/application/ports/BotProvisioning'
import { type MyBot } from '@/domain/bot'

const REQUEST_TIMEOUT_MS = 15_000
const RETRY_DELAY_MS = 5_000
// ponytail: past 90 s the answer is null and the action stays hidden until a
// reload; Hermes serves a new profile within 30 s. Refetch if that falls short.
const RETRY_BUDGET_MS = 90_000
const MY_BOT_PATH = '/_twake/v1/bots/me'
const MY_BOT_HOME_PATH = '/_twake/v1/bots/me/home'

export interface RetryTiming {
  requestTimeoutMs: number
  retryDelayMs: number
  retryBudgetMs: number
}

/**
 * The assistant of the user from ToM (DECISION.md D27): `POST
 * /_twake/v1/bots/me` with the Matrix access token creates the bot if
 * needed and answers `{ userId, deviceId, masterKey }`. ToM answers 503
 * until Hermes serves the new bot and its keys are published (Hermes picks
 * a new profile up within 30 s): the request is tried again every 5 s, for
 * 90 s at most. Once ToM gave the bot, it is never asked again. A 404 (bots
 * disabled) or any other answer gives null.
 * The body carries the timezone of the browser: ToM gives it to the agent,
 * whose clock and reminders follow it.
 */
export class TomBotProvisioning implements BotProvisioning {
  readonly #baseUrl: string
  readonly #getAuthorizationHeader: () => string | null
  readonly #timing: RetryTiming
  /** The request in flight, then the bot ToM gave. */
  #myBot: Promise<MyBot | null> | null = null

  constructor(
    baseUrl: string,
    getAuthorizationHeader: () => string | null,
    timing: RetryTiming = {
      requestTimeoutMs: REQUEST_TIMEOUT_MS,
      retryDelayMs: RETRY_DELAY_MS,
      retryBudgetMs: RETRY_BUDGET_MS
    }
  ) {
    this.#baseUrl = baseUrl
    this.#getAuthorizationHeader = getAuthorizationHeader
    this.#timing = timing
  }

  fetchMyBot(): Promise<MyBot | null> {
    // The screens that ask at the same time share one request
    this.#myBot ??= this.#askForMyBot()
    return this.#myBot
  }

  /** `POST /_twake/v1/bots/me/home`: ToM writes it in the profile of the bot. */
  async saveHomeRoom(roomId: string): Promise<void> {
    try {
      await fetch(`${this.#baseUrl}${MY_BOT_HOME_PATH}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: this.#getAuthorizationHeader() ?? ''
        },
        body: JSON.stringify({ room_id: roomId }),
        signal: AbortSignal.timeout(this.#timing.requestTimeoutMs)
      })
    } catch {
      // The home channel stays the former one: Hermes still answers
    }
  }

  async #askForMyBot(): Promise<MyBot | null> {
    const bot = await this.#waitForMyBot()
    // Without a bot (a refusal, an error), a later call asks again
    if (!bot) this.#myBot = null
    return bot
  }

  async #waitForMyBot(): Promise<MyBot | null> {
    const deadline = Date.now() + this.#timing.retryBudgetMs
    for (;;) {
      const answer = await this.#request()
      if (answer !== 'not_ready') return answer
      if (Date.now() + this.#timing.retryDelayMs > deadline) return null
      await new Promise(resolve =>
        setTimeout(resolve, this.#timing.retryDelayMs)
      )
    }
  }

  async #request(): Promise<MyBot | null | 'not_ready'> {
    try {
      const response = await fetch(`${this.#baseUrl}${MY_BOT_PATH}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: this.#getAuthorizationHeader() ?? ''
        },
        body: JSON.stringify({
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone
        }),
        signal: AbortSignal.timeout(this.#timing.requestTimeoutMs)
      })
      if (response.status === 503) return 'not_ready'
      if (!response.ok) return null
      return parseMyBot(await response.json())
    } catch (error) {
      return (error as { name?: unknown } | null)?.name === 'TimeoutError'
        ? 'not_ready'
        : null
    }
  }
}

export function parseMyBot(body: unknown): MyBot | null {
  if (typeof body !== 'object' || body === null) return null
  const { userId, deviceId, masterKey } = body as Record<string, unknown>
  return typeof userId === 'string' &&
    typeof deviceId === 'string' &&
    typeof masterKey === 'string' &&
    userId !== '' &&
    deviceId !== '' &&
    masterKey !== ''
    ? { userId, deviceId, masterKey }
    : null
}
