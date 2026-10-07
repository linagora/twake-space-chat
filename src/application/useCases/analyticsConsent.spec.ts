import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type ConsentStore } from '@/application/ports/ConsentStore'

import {
  makeAnalyticsConsent,
  makeTrackPage,
  makeTrackUiAction
} from './analyticsConsent'

const makeStore = (
  initial: boolean | null
): ConsentStore & { value: boolean | null } => {
  const store = {
    value: initial,
    read: () => Promise.resolve(store.value),
    write: (isGranted: boolean) => {
      store.value = isGranted
      return Promise.resolve()
    }
  }
  return store
}

describe('analyticsConsent', () => {
  it('sends nothing before the user was asked', async () => {
    const analytics = new InMemoryAnalytics()
    const consent = makeAnalyticsConsent({
      analytics,
      consentStore: makeStore(null)
    })

    expect(await consent.read()).toBe(null)
    expect(analytics.consent).toBe(null)
  })

  it('opts in on a yes, says so, and keeps it in the account settings', async () => {
    const analytics = new InMemoryAnalytics()
    const store = makeStore(null)

    await makeAnalyticsConsent({ analytics, consentStore: store }).choose(
      true,
      'pointer'
    )

    expect(store.value).toBe(true)
    expect(analytics.consent).toBe(true)
    expect(analytics.events).toEqual([
      { name: 'analytics_consent_given', input: 'pointer' }
    ])
  })

  it('keeps the choice for the error reports alone, without an analytics event', async () => {
    const analytics = new InMemoryAnalytics()
    const store = makeStore(null)

    await makeAnalyticsConsent({
      analytics,
      consentStore: store,
      scope: 'errors'
    }).choose(true, 'pointer')

    expect(store.value).toBe(true)
    expect(analytics.events).toEqual([])
  })

  it('applies a stored yes once read, and stops at once on a no', async () => {
    const analytics = new InMemoryAnalytics()
    const consent = makeAnalyticsConsent({
      analytics,
      consentStore: makeStore(true)
    })
    await consent.read()
    expect(analytics.consent).toBe(true)

    await consent.choose(false, 'keyboard')

    expect(analytics.consent).toBe(false)
    expect(analytics.events).toEqual([])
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
