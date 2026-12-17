import { type UserSettings } from '@/application/ports/UserSettings'
import { isRecord, readText } from '@/domain/json'
import { type SharedSettings } from '@/domain/twakeServices'

import { parseSharedTheme } from './parseTwakeServices'
import { tomRequest } from './tomRequest'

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
    if (!response.ok) throw new Error(`user_info: ${String(response.status)}`)
    const body: unknown = await response.json()
    const info = isRecord(body) ? body : {}
    return {
      theme: parseSharedTheme(info.theme),
      language: readText(info, 'language')
    }
  }
}
