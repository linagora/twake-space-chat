import { type Contact, type InvitationMedium } from '@/domain/contact'
import { type Result } from '@/domain/result'

export type SaveInvitationError = 'invitations_disabled' | 'request_failed'

/**
 * The people of the organisation, from the ToM server. Absent when the
 * homeserver has no ToM: Matrix works without it.
 */
export interface Directory {
  fetchContacts(query: string): Promise<readonly Contact[]>
  /** The address book of the user: their contacts and their organisation. */
  fetchAddressBook(): Promise<readonly Contact[]>
  fetchContact(userId: string): Promise<Contact | null>
  saveInvitation(
    contact: string,
    medium: InvitationMedium
  ): Promise<Result<SaveInvitationError>>
}
