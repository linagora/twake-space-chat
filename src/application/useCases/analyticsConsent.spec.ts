import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type ConsentStore } from '@/application/ports/ConsentStore'

import {
  makeAnalyticsConsent,
  makePseudonymousId,
  makeTrackPage,
  makeTrackUiAction
} from './analyticsConsent'

const makeStore = (
  initial: boolean | null
): ConsentStore & {
  value: boolean | null
} => {
  const store = {
    value: initial,
    read: () => store.value,
    write: (isGranted: boolean) => {
      store.value = isGranted
    }
  }
  return store
}

describe('analyticsConsent', () => {
  it('sends nothing and identifies nobody before the user says yes', () => {
    const analytics = new InMemoryAnalytics()
    const consent = makeAnalyticsConsent({
      analytics,
      consentStore: makeStore(null)
    })

    consent.start('abc')

    expect(consent.read()).toBe(null)
    expect(analytics.consent).toBe(null)
    expect(analytics.userId).toBe(null)
  })

  it('opts in and identifies the pseudonymous user on a yes', () => {
    const analytics = new InMemoryAnalytics()
    const store = makeStore(null)
    const consent = makeAnalyticsConsent({ analytics, consentStore: store })
    consent.start('abc')

    consent.choose(true, 'pointer')

    expect(store.value).toBe(true)
    expect(analytics.consent).toBe(true)
    expect(analytics.userId).toBe('abc')
    expect(analytics.events).toEqual([
      { name: 'analytics_consent_given', input: 'pointer' }
    ])
  })

  it('applies a stored yes at sign-in, and stops at once on a no', () => {
    const analytics = new InMemoryAnalytics()
    const consent = makeAnalyticsConsent({
      analytics,
      consentStore: makeStore(true)
    })
    consent.start('abc')
    expect(analytics.userId).toBe('abc')

    consent.choose(false, 'keyboard')

    expect(analytics.consent).toBe(false)
    expect(analytics.userId).toBe(null)
    expect(analytics.events).toEqual([])
  })
})

describe('makePseudonymousId', () => {
  it('gives the same id for the same user, without their name in it', async () => {
    const id = await makePseudonymousId('@clement:linagora.com')

    expect(id).toMatch(/^[0-9a-f]{64}$/)
    expect(await makePseudonymousId('@clement:linagora.com')).toBe(id)
    expect(id).not.toContain('clement')
  })
})

describe('trackPage', () => {
  it('reports the route pattern', () => {
    const analytics = new InMemoryAnalytics()

    makeTrackPage({ analytics })('/rooms/:roomId')

    expect(analytics.views).toEqual(['/rooms/:roomId'])
  })
})

describe('trackUiAction', () => {
  it('reports an action of a screen as it is', () => {
    const analytics = new InMemoryAnalytics()

    makeTrackUiAction({ analytics })({
      name: 'theme_changed',
      mode: 'dark',
      input: 'pointer'
    })

    expect(analytics.events).toEqual([
      { name: 'theme_changed', mode: 'dark', input: 'pointer' }
    ])
  })
})
