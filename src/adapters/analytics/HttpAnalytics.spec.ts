import { answer } from '@/test/http'

import { HttpAnalytics } from './HttpAnalytics'

interface Sent {
  url: string
  init: { method?: string; body?: unknown; keepalive?: boolean }
}

const setup = (): { analytics: HttpAnalytics; sent: Sent[] } => {
  const sent: Sent[] = []
  const analytics = new HttpAnalytics({
    url: 'https://side.test/analytics',
    app: 'twake-chat',
    version: '1.2.3',
    openId: {
      fetch: (url, init) => {
        sent.push({ url, init: init ?? {} })
        return Promise.resolve(answer(202))
      }
    },
    flushMs: 1000
  })
  return { analytics, sent }
}

describe('HttpAnalytics', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('keeps nothing before consent, even what a later yes would send', () => {
    const { analytics, sent } = setup()

    analytics.track({ name: 'room_list_filtered', input: 'keyboard' })
    analytics.setConsent(true)
    jest.advanceTimersByTime(5000)

    expect(sent).toEqual([])
  })

  it('sends the events of a few seconds together, through the OpenID fetch', () => {
    const { analytics, sent } = setup()
    analytics.setConsent(true)

    analytics.track({ name: 'room_list_filtered', input: 'keyboard' })
    analytics.page('/rooms/:roomId')
    jest.advanceTimersByTime(1000)

    expect(sent).toHaveLength(1)
    expect(sent[0]?.url).toBe('https://side.test/analytics/events')
    expect(sent[0]?.init.method).toBe('POST')
    expect(sent[0]?.init.keepalive).toBe(false)
    const body = sent[0]?.init.body as {
      app: string
      version: string
      events: { name: string; properties: object; view?: string; at: string }[]
    }
    expect(body.app).toBe('twake-chat')
    expect(body.version).toBe('1.2.3')
    expect(body.events.map(({ at: _at, ...event }) => event)).toEqual([
      { name: 'room_list_filtered', properties: { input: 'keyboard' } },
      { name: 'page_viewed', properties: {}, view: '/rooms/:roomId' }
    ])
  })

  it('drops what waits on a no or at sign-out', () => {
    const { analytics, sent } = setup()
    analytics.setConsent(true)
    analytics.track({ name: 'room_list_filtered', input: 'keyboard' })

    analytics.setConsent(false)
    jest.advanceTimersByTime(5000)

    expect(sent).toEqual([])
  })
})
