import {
  type Directory,
  type SaveContactError,
  type SaveInvitationError
} from '@/application/ports/Directory'
import {
  type Contact,
  type InvitationMedium,
  type SentInvitation
} from '@/domain/contact'
import { type Result } from '@/domain/result'

import {
  parseAddressBook,
  parseContact,
  parseContactMatches,
  parseInvitations
} from './tomContacts'
import { tomRequest } from './tomRequest'

const SEARCH_FIELDS = ['uid', 'mobile', 'mail', 'cn', 'displayName']
const SEARCH_LIMIT = 30

/**
 * The people of the organisation, from the ToM server (the endpoints are the
 * ones of twake-on-matrix, DECISION.md D11). ToM takes the Matrix access token
 * of the user as a bearer token.
 */
export class TomDirectory implements Directory {
  readonly #baseUrl: string
  readonly #getAuthorizationHeader: () => string

  constructor(baseUrl: string, getAuthorizationHeader: () => string) {
    this.#baseUrl = baseUrl
    this.#getAuthorizationHeader = getAuthorizationHeader
  }

  #request(
    path: string,
    init?:
      | { method: 'POST' | 'PUT'; body: unknown; signal?: AbortSignal }
      | { method: 'DELETE' }
  ): Promise<Response> {
    return tomRequest(this.#baseUrl, this.#getAuthorizationHeader, path, init)
  }

  async fetchContacts(
    query: string,
    signal?: AbortSignal
  ): Promise<readonly Contact[]> {
    try {
      const response = await this.#request('/_twake/identity/v1/lookup/match', {
        method: 'POST',
        body: {
          scope: SEARCH_FIELDS,
          fields: SEARCH_FIELDS,
          val: query,
          limit: SEARCH_LIMIT
        },
        signal
      })
      return response.ok ? parseContactMatches(await response.json()) : []
    } catch {
      return []
    }
  }

  /** Fails rather than answers empty: an outage is not an empty book. */
  async fetchAddressBook(): Promise<readonly Contact[]> {
    const response = await this.#request('/_twake/addressbook')
    if (!response.ok) throw new Error(`ToM answered ${String(response.status)}`)
    return parseAddressBook(await response.json())
  }

  /** Fails rather than answers empty: the names kept stay when ToM is down. */
  async fetchOwnContacts(): Promise<readonly Contact[]> {
    const response = await this.#request('/_twake/addressbook?personal=true')
    if (!response.ok) throw new Error(`ToM answered ${String(response.status)}`)
    return parseAddressBook(await response.json())
  }

  async saveContact(person: {
    userId: string
    displayName: string
  }): Promise<Result<SaveContactError>> {
    try {
      const response = await this.#request('/_twake/addressbook', {
        method: 'POST',
        body: {
          contacts: [{ mxid: person.userId, display_name: person.displayName }]
        }
      })
      return response.ok ? { ok: true } : { ok: false, error: 'request_failed' }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  async updateContact(
    contactId: string,
    person: { userId: string; displayName: string }
  ): Promise<Result<SaveContactError>> {
    try {
      const response = await this.#request(
        `/_twake/addressbook/${encodeURIComponent(contactId)}`,
        {
          method: 'PUT',
          body: { mxid: person.userId, display_name: person.displayName }
        }
      )
      return response.ok ? { ok: true } : { ok: false, error: 'request_failed' }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  async deleteContact(contactId: string): Promise<Result<SaveContactError>> {
    try {
      const response = await this.#request(
        `/_twake/addressbook/${encodeURIComponent(contactId)}`,
        { method: 'DELETE' }
      )
      return response.ok ? { ok: true } : { ok: false, error: 'request_failed' }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  async fetchInvitations(): Promise<readonly SentInvitation[]> {
    try {
      const response = await this.#request('/_twake/v1/invite/list')
      return response.ok
        ? parseInvitations(await response.json(), Date.now())
        : []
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
