import { type UserSettings } from '@/application/ports/UserSettings'
import { isRecord, readText } from '@/domain/json'
import { type SharedSettings } from '@/domain/twakeServices'

import { parseSharedTheme } from './parseTwakeServices'
import { tomRequest } from './tomRequest'

/**
 * The common settings of the user, from the `user_info` of ToM: ToM gives
 * the theme only to the user themself (DECISION.md D38), the language to
 * anyone (D67).
 */
export class TomUserSettings implements UserSettings {
  readonly #baseUrl: string
  readonly #userId: string
  readonly #getAuthorizationHeader: () => string

  constructor(
    baseUrl: string,
    userId: string,
    getAuthorizationHeader: () => string
  ) {
    this.#baseUrl = baseUrl
    this.#userId = userId
    this.#getAuthorizationHeader = getAuthorizationHeader
  }

  async fetchSettings(): Promise<SharedSettings> {
    const response = await tomRequest(
      this.#baseUrl,
      this.#getAuthorizationHeader,
      `/_twake/v1/user_info/${encodeURIComponent(this.#userId)}`
    )
    // An outage is not « no theme »: the caller keeps the theme in place
    if (!response.ok) throw new Error(`user_info: ${String(response.status)}`)
    const body: unknown = await response.json()
    const info = isRecord(body) ? body : {}
    return {
      theme: parseSharedTheme(info.theme),
      language: readText(info, 'language')
    }
  }
}
