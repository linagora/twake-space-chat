import { type UserSettings } from '@/application/ports/UserSettings'
import { parseSharedTheme, type SharedSettings } from '@/domain/twakeServices'

const REQUEST_TIMEOUT_MS = 15_000

/**
 * The common settings of the user, from the `user_info` of ToM: ToM gives
 * the theme only to the user themself (DECISION.md D38), the language to
 * anyone (D67).
 */
export class TomUserSettings implements UserSettings {
  readonly #baseUrl: string
  readonly #userId: string
  readonly #getAuthorizationHeader: () => string | null

  constructor(
    baseUrl: string,
    userId: string,
    getAuthorizationHeader: () => string | null
  ) {
    this.#baseUrl = baseUrl
    this.#userId = userId
    this.#getAuthorizationHeader = getAuthorizationHeader
  }

  async fetchSettings(): Promise<SharedSettings> {
    const response = await fetch(
      `${this.#baseUrl}/_twake/v1/user_info/${encodeURIComponent(this.#userId)}`,
      {
        headers: { authorization: this.#getAuthorizationHeader() ?? '' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      }
    )
    // An outage is not « no theme »: the caller keeps the theme in place
    if (!response.ok) throw new Error(`user_info: ${String(response.status)}`)
    const body: unknown = await response.json()
    const info =
      typeof body === 'object' && body !== null
        ? (body as Record<string, unknown>)
        : {}
    return {
      theme: parseSharedTheme(info.theme),
      language:
        typeof info.language === 'string' && info.language !== ''
          ? info.language
          : null
    }
  }
}
