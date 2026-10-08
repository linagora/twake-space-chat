import { HttpAnalytics } from './HttpAnalytics'

const setup = (): {
  analytics: HttpAnalytics
  sent: { url: string; init: RequestInit }[]
} => {
  const sent: { url: string; init: RequestInit }[] = []
  globalThis.fetch = ((url: string, init: RequestInit) => {
    sent.push({ url, init })
    return Promise.resolve(new Response(null, { status: 202 }))
  }) as typeof fetch
  const analytics = new HttpAnalytics({
    url: 'https://tom.test/analytics',
    app: 'twake-chat',
    version: '1.2.3',
    getAccessToken: () => 'syt_token',
    flushMs: 1000
  })
  return { analytics, sent }
}

describe('HttpAnalytics', () => {
  const nativeFetch = globalThis.fetch

  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
    globalThis.fetch = nativeFetch
  })

  it('keeps nothing before consent, even what a later yes would send', () => {
    const { analytics, sent } = setup()

    analytics.track({ name: 'room_list_filtered', input: 'keyboard' })
    analytics.setConsent(true)
    jest.advanceTimersByTime(5000)

    expect(sent).toEqual([])
  })

  it('sends the events of a few seconds together, with the token of the user', () => {
    const { analytics, sent } = setup()
    analytics.setConsent(true)

    analytics.track({ name: 'room_list_filtered', input: 'keyboard' })
    analytics.page('/rooms/:roomId')
    jest.advanceTimersByTime(1000)

    expect(sent).toHaveLength(1)
    expect(sent[0]?.url).toBe('https://tom.test/analytics/events')
    expect(sent[0]?.init.keepalive).toBe(false)
    expect(
      (sent[0]?.init.headers as Record<string, string>).authorization
    ).toBe('Bearer syt_token')
    const body = JSON.parse(sent[0]?.init.body as string) as {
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

  it('calls the native fetch as a function, not as its own method', () => {
    const calls: unknown[] = []
    const original = globalThis.fetch
    globalThis.fetch = function (this: unknown) {
      // The native fetch refuses any `this` but the global object
      if (this !== undefined && this !== globalThis) {
        throw new TypeError('Illegal invocation')
      }
      calls.push(this)
      return Promise.resolve(new Response(null, { status: 202 }))
    }
    try {
      const analytics = new HttpAnalytics({
        url: 'https://tom.test',
        app: 'twake-chat',
        version: '1',
        getAccessToken: () => 't'
      })
      analytics.setConsent(true)
      analytics.track({ name: 'room_list_filtered', input: 'keyboard' })

      analytics.flush()

      expect(calls).toHaveLength(1)
    } finally {
      globalThis.fetch = original
    }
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
