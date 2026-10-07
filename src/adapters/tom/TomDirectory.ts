import {
  type Directory,
  type SaveInvitationError
} from '@/application/ports/Directory'
import {
  parseAddressBook,
  parseContact,
  parseContactMatches,
  type Contact,
  type InvitationMedium
} from '@/domain/contact'
import { type Result } from '@/domain/result'

const REQUEST_TIMEOUT_MS = 15_000
const SEARCH_FIELDS = ['uid', 'mobile', 'mail', 'cn', 'displayName']
const SEARCH_LIMIT = 30

/**
 * The people of the organisation, from the ToM server (the endpoints are the
 * ones of twake-on-matrix, DECISION.md D11). ToM takes the Matrix access token
 * of the user as a bearer token.
 */
export class TomDirectory implements Directory {
  readonly #baseUrl: string
  readonly #getAuthorizationHeader: () => string | null

  constructor(baseUrl: string, getAuthorizationHeader: () => string | null) {
    this.#baseUrl = baseUrl
    this.#getAuthorizationHeader = getAuthorizationHeader
  }

  async #request(
    path: string,
    init: { method: 'GET' | 'POST'; body?: unknown } = { method: 'GET' }
  ): Promise<Response> {
    return fetch(`${this.#baseUrl}${path}`, {
      method: init.method,
      headers: {
        'content-type': 'application/json',
        authorization: this.#getAuthorizationHeader() ?? ''
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
  }

  async fetchContacts(query: string): Promise<readonly Contact[]> {
    try {
      const response = await this.#request('/_twake/identity/v1/lookup/match', {
        method: 'POST',
        body: {
          scope: SEARCH_FIELDS,
          fields: SEARCH_FIELDS,
          val: query,
          limit: SEARCH_LIMIT
        }
      })
      return response.ok ? parseContactMatches(await response.json()) : []
    } catch {
      return []
    }
  }

  async fetchAddressBook(): Promise<readonly Contact[]> {
    try {
      const response = await this.#request('/_twake/addressbook')
      return response.ok ? parseAddressBook(await response.json()) : []
    } catch {
      return []
    }
  }

  async fetchContact(userId: string): Promise<Contact | null> {
    try {
      const response = await this.#request(
        `/_twake/v1/user_info/${encodeURIComponent(userId)}`
      )
      return response.ok ? parseContact(await response.json()) : null
    } catch {
      return null
    }
  }

  async saveInvitation(
    contact: string,
    medium: InvitationMedium
  ): Promise<Result<SaveInvitationError>> {
    try {
      const response = await this.#request('/_twake/v1/invite', {
        method: 'POST',
        body: { contact, medium }
      })
      if (response.ok) return { ok: true }
      // ToM answers 400 « Invitations are not enabled » when the switch is off
      return {
        ok: false,
        error:
          response.status === 400 ? 'invitations_disabled' : 'request_failed'
      }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }
}
