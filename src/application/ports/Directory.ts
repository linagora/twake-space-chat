import {
  type Contact,
  type InvitationMedium,
  type SentInvitation
} from '@/domain/contact'
import { type Result } from '@/domain/result'

export type SaveContactError = 'request_failed'

export type SaveInvitationError = 'invitations_disabled' | 'request_failed'

/**
 * The people of the organisation, from the ToM server. Absent when the
 * homeserver has no ToM: Matrix works without it.
 */
export interface Directory {
  /** `signal` aborts the request of a search the user typed past (#1363). */
  fetchContacts(
    query: string,
    signal?: AbortSignal
  ): Promise<readonly Contact[]>
  /**
   * The address book of the user: their contacts and their organisation.
   * Fails when ToM cannot be read: an outage is not an empty book.
   */
  fetchAddressBook(): Promise<readonly Contact[]>
  /** Their contacts alone, without reading the organisation. */
  fetchOwnContacts(): Promise<readonly Contact[]>
  /** Adds a person to the address book of the user. */
  saveContact(person: {
    userId: string
    displayName: string
  }): Promise<Result<SaveContactError>>
  /** Renames a person of the address book; `contactId`: `Contact.contactId`. */
  updateContact(
    contactId: string,
    person: { userId: string; displayName: string }
  ): Promise<Result<SaveContactError>>
  /** Takes a person out of it; `contactId`: `Contact.contactId`. */
  deleteContact(contactId: string): Promise<Result<SaveContactError>>
  /** The invitations the user sent, the latest first. */
  fetchInvitations(): Promise<readonly SentInvitation[]>
  fetchContact(userId: string): Promise<Contact | null>
  saveInvitation(
    contact: string,
    medium: InvitationMedium
  ): Promise<Result<SaveInvitationError>>
}
