import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type ContactsVisibilityStore } from '@/application/ports/ContactsVisibility'

import { makeSetContactsVisibility } from './contactsVisibility'

/** A store that keeps what it is given, or fails. */
const makeStore = (
  fails = false
): ContactsVisibilityStore & { saved: string[] } => {
  const saved: string[] = []
  return {
    saved,
    fetch: () => Promise.resolve(null),
    save: visibility => {
      saved.push(visibility)
      return Promise.resolve(
        fails ? { ok: false, error: 'request_failed' } : { ok: true }
      )
    }
  }
}

describe('makeSetContactsVisibility', () => {
  it('saves the choice and tells which one it was', async () => {
    const contactsVisibility = makeStore()
    const analytics = new InMemoryAnalytics()

    const result = await makeSetContactsVisibility({
      contactsVisibility,
      analytics
    })('contacts', 'pointer')

    expect(result).toEqual({ ok: true })
    expect(contactsVisibility.saved).toEqual(['contacts'])
    expect(analytics.events).toEqual([
      {
        name: 'contacts_visibility_changed',
        visibility: 'contacts',
        input: 'pointer'
      }
    ])
  })

  it('tracks the failure', async () => {
    const analytics = new InMemoryAnalytics()

    const result = await makeSetContactsVisibility({
      contactsVisibility: makeStore(true),
      analytics
    })('public', 'pointer')

    expect(result.ok).toBe(false)
    expect(analytics.events[1]).toEqual({
      name: 'contacts_visibility_failed',
      errorCode: 'request_failed'
    })
  })
})
