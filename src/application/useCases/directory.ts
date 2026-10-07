import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type Directory,
  type SaveInvitationError
} from '@/application/ports/Directory'
import { parseInvitationTarget, type Contact } from '@/domain/contact'
import { type Result } from '@/domain/result'

export type SearchContacts = (
  query: string,
  input: InputMethod
) => Promise<readonly Contact[]>

export type FetchAddressBook = () => Promise<readonly Contact[]>

/** The contacts screen: the address book of the user, by name. */
export function makeFetchAddressBook(deps: {
  directory: Directory
}): FetchAddressBook {
  return () => deps.directory.fetchAddressBook()
}

/** The search of people. The query is not tracked: only that a search ran. */
export function makeSearchContacts(deps: {
  directory: Directory
  analytics: Analytics
}): SearchContacts {
  const { directory, analytics } = deps

  return async (query, input) => {
    const contacts =
      query.trim() === '' ? [] : await directory.fetchContacts(query.trim())
    analytics.track({
      name: 'contacts_searched',
      input,
      resultCount: contacts.length
    })
    return contacts
  }
}

export type InviteContactError = 'invalid_contact' | SaveInvitationError

export type InviteContact = (
  contact: string,
  input: InputMethod
) => Promise<Result<InviteContactError>>

/** Invites somebody who has no account yet, by e-mail or phone number. */
export function makeInviteContact(deps: {
  directory: Directory
  analytics: Analytics
}): InviteContact {
  const { directory, analytics } = deps

  return async (contact, input) => {
    const target = parseInvitationTarget(contact)
    // The address is personal data: only the medium is tracked
    analytics.track({
      name: 'invitation_sent',
      medium: target?.medium ?? 'unknown',
      input
    })
    const result: Result<InviteContactError> = target
      ? await directory.saveInvitation(target.contact, target.medium)
      : { ok: false, error: 'invalid_contact' }
    analytics.track(
      result.ok && target
        ? { name: 'invitation_succeeded', medium: target.medium }
        : {
            name: 'invitation_failed',
            errorCode: result.ok ? 'unknown' : result.error
          }
    )
    return result
  }
}

export type FetchPerson = (userId: string) => Promise<Contact | null>

/** What ToM knows of a person (e-mail, phone), for their card. */
export function makeFetchPerson(deps: { directory: Directory }): FetchPerson {
  return userId => deps.directory.fetchContact(userId)
}
