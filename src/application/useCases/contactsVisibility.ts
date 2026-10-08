import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type ContactsVisibilityStore } from '@/application/ports/ContactsVisibility'
import { type ContactsVisibility } from '@/domain/contactsVisibility'
import { type Result } from '@/domain/result'

import { tracked } from './tracked'

export type FetchContactsVisibility = () => Promise<ContactsVisibility | null>

export function makeFetchContactsVisibility(deps: {
  contactsVisibility: ContactsVisibilityStore
}): FetchContactsVisibility {
  return () => deps.contactsVisibility.fetch()
}

export type SetContactsVisibility = (
  visibility: ContactsVisibility,
  input: InputMethod
) => Promise<Result<'request_failed'>>

/** The user chooses who sees their e-mail and phone (D78). */
export function makeSetContactsVisibility(deps: {
  contactsVisibility: ContactsVisibilityStore
  analytics: Analytics
}): SetContactsVisibility {
  const { contactsVisibility, analytics } = deps

  return (visibility, input) =>
    tracked(
      analytics,
      { name: 'contacts_visibility_changed', visibility, input },
      () => contactsVisibility.save(visibility),
      errorCode => ({ name: 'contacts_visibility_failed', errorCode })
    )
}
