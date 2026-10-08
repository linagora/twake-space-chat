import { type ContactsVisibility } from '@/domain/contactsVisibility'
import { type Result } from '@/domain/result'

/** Who sees the e-mail and phone of the user, as ToM keeps it (D78). */
export interface ContactsVisibilityStore {
  /** Null when ToM has no answer: the choice is not shown. */
  fetch(): Promise<ContactsVisibility | null>
  save(visibility: ContactsVisibility): Promise<Result<'request_failed'>>
}
