import { type BotProvisioning } from '@/application/ports/BotProvisioning'
import { type MyBot, type MyBotAnswer } from '@/domain/bot'

const REQUEST_TIMEOUT_MS = 15_000
const RETRY_DELAY_MS = 5_000
// ponytail: past 90 s the answer is null and the action stays hidden until a
// reload; Hermes serves a new profile within 30 s. Refetch if that falls short.
const RETRY_BUDGET_MS = 90_000
const MY_BOT_PATH = '/_twake/v1/bots/me'
const MY_BOT_HOME_PATH = '/_twake/v1/bots/me/home'
const MY_BOT_RECOVER_PATH = '/_twake/v1/bots/me/recover'
/** The 422 of ToM while the identity of the bot waits for its owner. */
const RECOVERY_NEEDED = 'M_BOT_RECOVERY_NEEDED'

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
 * 90 s at most. A 404 (bots disabled) or any other answer gives null.
 * A 422 `M_BOT_RECOVERY_NEEDED` says the agent lost the identity of the bot:
 * `saveRecovery` asks for it back, and ToM answers the same 422 until the
 * agent has it again, which counts as not ready then.
 * The body carries the timezone of the browser: ToM gives it to the agent,
 * whose clock and reminders follow it.
 */
export class TomBotProvisioning implements BotProvisioning {
  readonly #baseUrl: string
  readonly #getAuthorizationHeader: () => string | null
  readonly #timing: RetryTiming
  #recovering = false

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

  async fetchMyBot(): Promise<MyBotAnswer> {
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

  /** `POST /_twake/v1/bots/me/recover`: ToM queues it at the agent (202). */
  async saveRecovery(): Promise<boolean> {
    try {
      const response = await fetch(`${this.#baseUrl}${MY_BOT_RECOVER_PATH}`, {
        method: 'POST',
        headers: { authorization: this.#getAuthorizationHeader() ?? '' },
        signal: AbortSignal.timeout(this.#timing.requestTimeoutMs)
      })
      this.#recovering = response.ok
      return response.ok
    } catch {
      return false
    }
  }

  async #request(): Promise<MyBotAnswer | 'not_ready'> {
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
      if (response.status === 422 && (await isRecoveryNeeded(response))) {
        return this.#recovering ? 'not_ready' : 'recovery_needed'
      }
      if (!response.ok) return null
      this.#recovering = false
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

async function isRecoveryNeeded(response: Response): Promise<boolean> {
  const body = (await response.json().catch(() => null)) as {
    errcode?: unknown
  } | null
  return body?.errcode === RECOVERY_NEEDED
}
