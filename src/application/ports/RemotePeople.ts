import { type Contact } from '@/domain/contact'

/**
 * The card of a person of another server, read on the ToM of their server
 * (DECISION.md D953). Null when their server runs none or refuses.
 */
export interface RemotePeople {
  fetchContact(userId: string): Promise<Contact | null>
}
