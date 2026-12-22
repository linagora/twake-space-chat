import { type Contact } from '@/domain/contact'

export interface RemotePeople {
  fetchContact(userId: string): Promise<Contact | null>
}
