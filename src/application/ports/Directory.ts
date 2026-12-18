import {
  type Contact,
  type InvitationMedium,
  type SentInvitation
} from '@/domain/contact'
import { type Result } from '@/domain/result'

export type SaveContactError = 'request_failed'

export type SaveInvitationError = 'invitations_disabled' | 'request_failed'

export interface Directory {
  fetchContacts(
    query: string,
    signal?: AbortSignal
  ): Promise<readonly Contact[]>
  fetchAddressBook(): Promise<readonly Contact[]>
  fetchOwnContacts(): Promise<readonly Contact[]>
  saveContact(person: {
    userId: string
    displayName: string
  }): Promise<Result<SaveContactError>>
  updateContact(
    contactId: string,
    person: { userId: string; displayName: string }
  ): Promise<Result<SaveContactError>>
  deleteContact(contactId: string): Promise<Result<SaveContactError>>
  fetchInvitations(): Promise<readonly SentInvitation[]>
  fetchContact(userId: string): Promise<Contact | null>
  saveInvitation(
    contact: string,
    medium: InvitationMedium
  ): Promise<Result<SaveInvitationError>>
}
