import { type ContactsVisibilityStore } from '@/application/ports/ContactsVisibility'
import {
  parseContactsVisibility,
  type ContactsVisibility
} from '@/domain/contactsVisibility'
import { isRecord } from '@/domain/json'
import { type Result } from '@/domain/result'

import { tomRequest } from './tomRequest'

/**
 * `visibility` of ToM (`/user_info/{id}/visibility`): who sees the e-mail and
 * the phone of the user. Both fields follow the one choice (D78).
 */
export class TomContactsVisibility implements ContactsVisibilityStore {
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

  get #path(): string {
    return `/_twake/v1/user_info/${encodeURIComponent(this.#userId)}/visibility`
  }

  async fetch(): Promise<ContactsVisibility | null> {
    try {
      const response = await tomRequest(
        this.#baseUrl,
        this.#getAuthorizationHeader,
        this.#path
      )
      if (!response.ok) return null
      const body: unknown = await response.json()
      return isRecord(body) ? parseContactsVisibility(body.visibility) : null
    } catch {
      return null
    }
  }

  async save(
    visibility: ContactsVisibility
  ): Promise<Result<'request_failed'>> {
    try {
      const response = await tomRequest(
        this.#baseUrl,
        this.#getAuthorizationHeader,
        this.#path,
        {
          method: 'POST',
          body: {
            matrix_id: this.#userId,
            visibility,
            visible_fields: ['email', 'phone']
          }
        }
      )
      return response.ok ? { ok: true } : { ok: false, error: 'request_failed' }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }
}
