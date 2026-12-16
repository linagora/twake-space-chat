import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type Directory,
  type SaveContactError,
  type SaveInvitationError
} from '@/application/ports/Directory'
import { type RemotePeople } from '@/application/ports/RemotePeople'
import { type RoomManagement } from '@/application/ports/RoomManagement'
import {
  parseInvitationTarget,
  type Contact,
  type SentInvitation
} from '@/domain/contact'
import { pickAttendees, type MeetingAttendees } from '@/domain/meeting'
import { type Result } from '@/domain/result'
import { isNameTooLong } from '@/domain/text'

import { tracked } from './tracked'

/** `signal` cancels a search the user typed past (#1363). */
export type SearchContacts = (
  query: string,
  input: InputMethod,
  signal?: AbortSignal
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

  return async (query, input, signal) => {
    const contacts =
      query.trim() === ''
        ? []
        : await directory.fetchContacts(query.trim(), signal)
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

const serverOf = (userId: string): string =>
  userId.slice(userId.indexOf(':') + 1)

/**
 * What ToM knows of a person (e-mail, phone), for their card: the own ToM for
 * the own server, the ToM of their server for another (D953).
 */
export function makeFetchPerson(deps: {
  directory: Directory
  remotePeople: RemotePeople
  ownUserId: string
}): FetchPerson {
  const ownServer = serverOf(deps.ownUserId)
  return userId =>
    serverOf(userId) === ownServer
      ? deps.directory.fetchContact(userId)
      : deps.remotePeople.fetchContact(userId)
}

export type FetchMeetingAttendees = (
  roomId: string,
  ownUserId: string,
  /** The address book the caller already holds; absent: read from ToM. */
  addressBook?: readonly Contact[]
) => Promise<MeetingAttendees>

/**
 * Who a meeting of a room invites. The address book gives the addresses of the
 * organisation, where `/user_info` hides those a person keeps private (D672).
 */
export function makeFetchMeetingAttendees(deps: {
  roomManagement: Pick<RoomManagement, 'fetchMembers'>
  directory: Directory | null
}): FetchMeetingAttendees {
  return async (roomId, ownUserId, book) => {
    const [members, addressBook] = await Promise.all([
      deps.roomManagement.fetchMembers(roomId),
      book ?? deps.directory?.fetchAddressBook() ?? []
    ])
    return pickAttendees(members, addressBook, ownUserId)
  }
}

/** `name_too_long`: past `MAX_NAME_LENGTH` (D351). */
export type ContactNameError = SaveContactError | 'name_too_long'

export type AddContact = (
  person: { userId: string; displayName: string },
  input: InputMethod
) => Promise<Result<ContactNameError>>

/** Adds a person to the address book of the user. */
export function makeAddContact(deps: {
  directory: Directory
  analytics: Analytics
}): AddContact {
  const { directory, analytics } = deps

  return (person, input) =>
    tracked(
      analytics,
      { name: 'contact_added', input },
      async (): Promise<Result<ContactNameError>> =>
        isNameTooLong(person.displayName)
          ? { ok: false, error: 'name_too_long' }
          : directory.saveContact(person),
      errorCode => ({ name: 'contact_add_failed', errorCode })
    )
}

export type UpdateContact = (
  contactId: string,
  person: { userId: string; displayName: string },
  input: InputMethod
) => Promise<Result<ContactNameError>>

/** Renames a person of the address book of the user (the only field ToM keeps). */
export function makeUpdateContact(deps: {
  directory: Directory
  analytics: Analytics
}): UpdateContact {
  const { directory, analytics } = deps

  return (contactId, person, input) =>
    tracked(
      analytics,
      { name: 'contact_updated', input },
      async (): Promise<Result<ContactNameError>> =>
        isNameTooLong(person.displayName)
          ? { ok: false, error: 'name_too_long' }
          : directory.updateContact(contactId, person),
      errorCode => ({ name: 'contact_update_failed', errorCode })
    )
}

export type RemoveContact = (
  contactId: string,
  input: InputMethod
) => Promise<Result<SaveContactError>>

/** Takes a person out of the address book of the user. */
export function makeRemoveContact(deps: {
  directory: Directory
  analytics: Analytics
}): RemoveContact {
  const { directory, analytics } = deps

  return (contactId, input) =>
    tracked(
      analytics,
      { name: 'contact_removed', input },
      () => directory.deleteContact(contactId),
      errorCode => ({ name: 'contact_remove_failed', errorCode })
    )
}

export type FetchSentInvitations = () => Promise<readonly SentInvitation[]>

/** The invitations the user sent, with what became of them. */
export function makeFetchSentInvitations(deps: {
  directory: Directory
}): FetchSentInvitations {
  return () => deps.directory.fetchInvitations()
}
