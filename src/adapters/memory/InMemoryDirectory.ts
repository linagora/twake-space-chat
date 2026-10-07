import {
  type Directory,
  type SaveInvitationError
} from '@/application/ports/Directory'
import { type Contact, type InvitationMedium } from '@/domain/contact'
import { type Result } from '@/domain/result'

export class InMemoryDirectory implements Directory {
  readonly invitations: { contact: string; medium: InvitationMedium }[] = []
  readonly #contacts: readonly Contact[]
  readonly #invitationsEnabled: boolean

  constructor(options: {
    contacts?: readonly Contact[]
    invitationsEnabled?: boolean
  }) {
    this.#contacts = options.contacts ?? []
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
