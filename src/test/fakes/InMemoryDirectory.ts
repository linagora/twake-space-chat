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

export class InMemoryDirectory implements Directory {
  readonly invitations: { contact: string; medium: InvitationMedium }[] = []
  #contacts: readonly Contact[]
  readonly #sent: readonly SentInvitation[]
  readonly #invitationsEnabled: boolean

  constructor(options: {
    contacts?: readonly Contact[]
    sentInvitations?: readonly SentInvitation[]
    invitationsEnabled?: boolean
  }) {
    this.#contacts = options.contacts ?? []
    this.#sent = options.sentInvitations ?? []
    this.#invitationsEnabled = options.invitationsEnabled ?? true
  }

  fetchContacts(query: string): Promise<readonly Contact[]> {
    const needle = query.toLowerCase()
    return Promise.resolve(
      this.#contacts.filter(contact =>
        `${contact.displayName} ${contact.userId}`
          .toLowerCase()
          .includes(needle)
      )
    )
  }

  fetchAddressBook(): Promise<readonly Contact[]> {
    return Promise.resolve(this.#contacts)
  }

  fetchOwnContacts(): Promise<readonly Contact[]> {
    return Promise.resolve(
      this.#contacts.filter(contact => contact.contactId !== undefined)
    )
  }

  saveContact(person: {
    userId: string
    displayName: string
  }): Promise<Result<SaveContactError>> {
    this.#contacts = [
      ...this.#contacts.filter(contact => contact.userId !== person.userId),
      {
        userId: person.userId,
        displayName: person.displayName,
        firstName: null,
        lastName: null,
        emails: [],
        phones: [],
        avatarUrl: null,
        contactId: `contact-${person.userId}`
      }
    ]
    return Promise.resolve({ ok: true })
  }

  updateContact(
    contactId: string,
    person: { userId: string; displayName: string }
  ): Promise<Result<SaveContactError>> {
    this.#contacts = this.#contacts.map(contact =>
      contact.contactId === contactId
        ? { ...contact, displayName: person.displayName }
        : contact
    )
    return Promise.resolve({ ok: true })
  }

  deleteContact(contactId: string): Promise<Result<SaveContactError>> {
    this.#contacts = this.#contacts.filter(
      contact => contact.contactId !== contactId
    )
    return Promise.resolve({ ok: true })
  }

  fetchInvitations(): Promise<readonly SentInvitation[]> {
    return Promise.resolve(this.#sent)
  }

  fetchContact(userId: string): Promise<Contact | null> {
    return Promise.resolve(
      this.#contacts.find(contact => contact.userId === userId) ?? null
    )
  }

  saveInvitation(
    contact: string,
    medium: InvitationMedium
  ): Promise<Result<SaveInvitationError>> {
    if (!this.#invitationsEnabled) {
      return Promise.resolve({ ok: false, error: 'invitations_disabled' })
    }
    this.invitations.push({ contact, medium })
    return Promise.resolve({ ok: true })
  }
}
