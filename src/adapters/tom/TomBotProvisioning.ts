import { type BotProvisioning } from '@/application/ports/BotProvisioning'
import { type MyBot } from '@/domain/bot'

const REQUEST_TIMEOUT_MS = 15_000
const MY_BOT_PATH = '/_twake/v1/bots/me'

/**
 * The assistant of the user from ToM (DECISION.md D27): `POST
 * /_twake/v1/bots/me` with the Matrix access token creates the bot if
 * needed and answers `{ userId, deviceId, masterKey }`.
 */
export class TomBotProvisioning implements BotProvisioning {
  readonly #baseUrl: string
  readonly #getAuthorizationHeader: () => string | null

  constructor(baseUrl: string, getAuthorizationHeader: () => string | null) {
    this.#baseUrl = baseUrl
    this.#getAuthorizationHeader = getAuthorizationHeader
  }

  async fetchMyBot(): Promise<MyBot | null> {
    try {
      const response = await fetch(`${this.#baseUrl}${MY_BOT_PATH}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: this.#getAuthorizationHeader() ?? ''
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      })
      if (!response.ok) return null
      return parseMyBot(await response.json())
    } catch {
      return null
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
