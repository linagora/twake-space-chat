import { type ContactsVisibility } from '@/domain/contactsVisibility'
import { type Result } from '@/domain/result'

export interface ContactsVisibilityStore {
  fetch(): Promise<ContactsVisibility | null>
  save(visibility: ContactsVisibility): Promise<Result<'request_failed'>>
}
