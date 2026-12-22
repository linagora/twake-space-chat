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

export type SearchContacts = (
  query: string,
  input: InputMethod,
  signal?: AbortSignal
) => Promise<readonly Contact[]>

export type FetchAddressBook = () => Promise<readonly Contact[]>

export function makeFetchAddressBook(deps: {
  directory: Directory
}): FetchAddressBook {
  return () => deps.directory.fetchAddressBook()
}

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

export function makeInviteContact(deps: {
  directory: Directory
  analytics: Analytics
}): InviteContact {
  const { directory, analytics } = deps

  return async (contact, input) => {
    const target = parseInvitationTarget(contact)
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
  addressBook?: readonly Contact[]
) => Promise<MeetingAttendees>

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

export type ContactNameError = SaveContactError | 'name_too_long'

export type AddContact = (
  person: { userId: string; displayName: string },
  input: InputMethod
) => Promise<Result<ContactNameError>>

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

export function makeFetchSentInvitations(deps: {
  directory: Directory
}): FetchSentInvitations {
  return () => deps.directory.fetchInvitations()
}
