/** @jest-environment jsdom */
import { HttpAnalytics } from './HttpAnalytics'

/*
 * Need of 2026-11-25 (product owner): analytics are fully anonymous. Every
 * batch carries one random visit id (UUID v4), the same in every tab of the
 * browser during a visit, kept in localStorage under
 * `twake-chat.analytics-visit` (`STORAGE_KEYS.analyticsVisit`, the convention
 * of the browser storage keys) as `{ id, lastAt }`. A new id when the key
 * is absent, unreadable or invalid, or its last event is more than 30 minutes
 * old; each event pushed refreshes `lastAt`. Nothing is written before
 * consent; a no removes the key; a private window still sends, with an id in
 * memory.
 */
// Hard-coded on purpose: the name on the disks of the users.
const VISIT_KEY = 'twake-chat.analytics-visit'
const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const MINUTE = 60_000

interface Body {
  app: string
  version: string
  visit: string
  events: { name: string; properties: object; view?: string; at: string }[]
}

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
        // ponytail: jsdom has no Response; the adapter reads nothing of it
        return Promise.resolve({ ok: true, status: 202 } as Response)
      }
    },
    flushMs: 1000
  })
  return { analytics, sent }
}

/** One event, and the batch that carries it once the flush delay is over. */
const sendOneBatch = (analytics: HttpAnalytics): void => {
  analytics.track({ name: 'room_list_filtered', input: 'keyboard' })
  jest.advanceTimersByTime(1000)
}

/** The visit ids the server received, one per batch. */
const visitsOf = (sent: Sent[]): unknown[] =>
  sent.map(({ init }) => (init.body as Body).visit)

/** A private window: the storage refuses every read and every write. */
const storageIsRefused = (): void => {
  const refuse = (): never => {
    throw new DOMException('The operation is insecure.', 'SecurityError')
  }
  jest.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse)
  jest.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse)
  jest.spyOn(Storage.prototype, 'removeItem').mockImplementation(refuse)
}

describe('HttpAnalytics', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.setSystemTime(new Date('2026-11-25T10:00:00Z'))
    localStorage.clear()
  })

  afterEach(() => {
    jest.restoreAllMocks()
    localStorage.clear()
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
    const body = sent[0]?.init.body as Body
    expect(body.app).toBe('twake-chat')
    expect(body.version).toBe('1.2.3')
    expect(body.events.map(({ at: _at, ...event }) => event)).toEqual([
      {
        name: 'room_list_filtered',
        properties: { input: 'keyboard', client: 'react' }
      },
      {
        name: 'page_viewed',
        properties: { client: 'react' },
        view: '/rooms/:roomId'
      }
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

  it('a batch carries a random visit id and nothing else that names the user', () => {
    const { analytics, sent } = setup()
    analytics.setConsent(true)

    sendOneBatch(analytics)

    const body = sent[0]?.init.body as Body
    expect(Object.keys(body).sort()).toEqual([
      'app',
      'events',
      'version',
      'visit'
    ])
    expect(body.visit).toMatch(UUID_V4)
  })

  it('the batches of one visit carry the same id', () => {
    const { analytics, sent } = setup()
    analytics.setConsent(true)

    sendOneBatch(analytics)
    jest.advanceTimersByTime(29 * MINUTE)
    sendOneBatch(analytics)

    const [first, second] = visitsOf(sent)
    expect(first).toMatch(UUID_V4)
    expect(second).toBe(first)
  })

  it('a visit ends after 30 minutes without an event: the next batch has a new id', () => {
    const { analytics, sent } = setup()
    analytics.setConsent(true)

    sendOneBatch(analytics)
    jest.advanceTimersByTime(31 * MINUTE)
    sendOneBatch(analytics)

    const [first, second] = visitsOf(sent)
    expect(first).toMatch(UUID_V4)
    expect(second).toMatch(UUID_V4)
    expect(second).not.toBe(first)
  })

  it('each event keeps the visit going, however long it lasts', () => {
    const { analytics, sent } = setup()
    analytics.setConsent(true)

    for (let i = 0; i < 4; i += 1) {
      sendOneBatch(analytics)
      jest.advanceTimersByTime(20 * MINUTE)
    }

    const visits = visitsOf(sent)
    expect(visits).toHaveLength(4)
    expect(visits[0]).toMatch(UUID_V4)
    expect(new Set(visits).size).toBe(1)
  })

  it('every tab of the browser sends the same visit id', () => {
    const tab1 = setup()
    const tab2 = setup()
    tab1.analytics.setConsent(true)
    tab2.analytics.setConsent(true)

    sendOneBatch(tab1.analytics)
    jest.advanceTimersByTime(10 * MINUTE)
    sendOneBatch(tab2.analytics)

    const [inTab1] = visitsOf(tab1.sent)
    const [inTab2] = visitsOf(tab2.sent)
    expect(inTab1).toMatch(UUID_V4)
    expect(inTab2).toBe(inTab1)
  })

  it('a visit kept by the browser is where other tabs read it, with its last event', () => {
    const { analytics, sent } = setup()
    analytics.setConsent(true)

    sendOneBatch(analytics)
    jest.advanceTimersByTime(5 * MINUTE)
    analytics.track({ name: 'room_list_filtered', input: 'pointer' })
    const lastEventAt = Date.now()
    jest.advanceTimersByTime(1000)

    const [visit] = visitsOf(sent)
    expect(JSON.parse(localStorage.getItem(VISIT_KEY) ?? 'null')).toEqual({
      id: visit,
      lastAt: lastEventAt
    })
  })

  it('a visit another tab used 30 minutes ago, to the millisecond, goes on', () => {
    const kept = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b'
    localStorage.setItem(
      VISIT_KEY,
      JSON.stringify({ id: kept, lastAt: Date.now() - 30 * MINUTE })
    )
    const { analytics, sent } = setup()
    analytics.setConsent(true)

    sendOneBatch(analytics)

    expect(visitsOf(sent)).toEqual([kept])
  })

  it('a visit another tab left 30 minutes and 1 ms ago is over', () => {
    const kept = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b'
    localStorage.setItem(
      VISIT_KEY,
      JSON.stringify({ id: kept, lastAt: Date.now() - 30 * MINUTE - 1 })
    )
    const { analytics, sent } = setup()
    analytics.setConsent(true)

    sendOneBatch(analytics)

    const [visit] = visitsOf(sent)
    expect(visit).toMatch(UUID_V4)
    expect(visit).not.toBe(kept)
  })

  // Each one used a minute ago: only its shape, never its age, ends it
  const recent = (): number => Date.now() - MINUTE
  it.each([
    ['not JSON', () => '{not json'],
    ['not an object', () => '"3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b"'],
    [
      'an id that is no UUID',
      () => JSON.stringify({ id: 'me', lastAt: recent() })
    ],
    [
      'an id that is a UUID of another version than 4',
      () =>
        JSON.stringify({
          id: '3f2b8c1e-5a4d-1e6f-9b7a-1c2d3e4f5a6b',
          lastAt: recent()
        })
    ],
    [
      'an id that is no string',
      () =>
        JSON.stringify({
          id: ['3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b'],
          lastAt: recent()
        })
    ],
    [
      'no time of the last event',
      () => JSON.stringify({ id: '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b' })
    ],
    [
      'a time of the last event that is no number',
      () =>
        JSON.stringify({
          id: '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b',
          lastAt: String(recent())
        })
    ]
  ])('a kept visit that is %s starts a new one', (_case, stored) => {
    localStorage.setItem(VISIT_KEY, stored())
    const { analytics, sent } = setup()
    analytics.setConsent(true)

    sendOneBatch(analytics)

    const [visit] = visitsOf(sent)
    expect(visit).toMatch(UUID_V4)
    expect(visit).not.toBe('3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b')
  })

  it('writes nothing in the browser before consent', () => {
    const { analytics } = setup()

    analytics.track({ name: 'room_list_filtered', input: 'keyboard' })
    analytics.page('/rooms/:roomId')
    jest.advanceTimersByTime(5000)

    expect(localStorage.getItem(VISIT_KEY)).toBeNull()
    expect(localStorage).toHaveLength(0)
  })

  it('a no forgets the visit, and the next yes starts a new one', () => {
    const { analytics, sent } = setup()
    analytics.setConsent(true)
    sendOneBatch(analytics)

    analytics.setConsent(false)
    expect(localStorage.getItem(VISIT_KEY)).toBeNull()

    analytics.setConsent(true)
    sendOneBatch(analytics)

    const [before, after] = visitsOf(sent)
    expect(before).toMatch(UUID_V4)
    expect(after).toMatch(UUID_V4)
    expect(after).not.toBe(before)
  })

  it('a private window still sends, with one visit id kept in memory', () => {
    storageIsRefused()
    const { analytics, sent } = setup()
    analytics.setConsent(true)

    sendOneBatch(analytics)
    jest.advanceTimersByTime(10 * MINUTE)
    sendOneBatch(analytics)

    expect(sent).toHaveLength(2)
    const [first, second] = visitsOf(sent)
    expect(first).toMatch(UUID_V4)
    expect(second).toBe(first)
  })

  it('a no in a private window still drops what waits', () => {
    storageIsRefused()
    const { analytics, sent } = setup()
    analytics.setConsent(true)
    analytics.track({ name: 'room_list_filtered', input: 'keyboard' })

    expect(() => {
      analytics.setConsent(false)
    }).not.toThrow()
    jest.advanceTimersByTime(5000)

    expect(sent).toEqual([])
  })
})

/*
 * Need of 2026-12-03 (D805): no event leaves the browser with a room id. A
 * direct room id is stable and belongs to two people: it would link visits that
 * the visit id keeps apart. The events keep `roomId` and `toRoomId` in their
 * types; only the wire drops them.
 */
describe('HttpAnalytics, rooms stay on the device', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    localStorage.clear()
  })
  afterEach(() => {
    jest.useRealTimers()
    localStorage.clear()
  })

  const propertiesSentFor = (
    event: Parameters<HttpAnalytics['track']>[0]
  ): Record<string, unknown> => {
    const { analytics, sent } = setup()
    analytics.setConsent(true)
    analytics.track(event)
    jest.advanceTimersByTime(1000)
    return (sent[0]?.init.body as Body).events[0]?.properties as Record<
      string,
      unknown
    >
  }

  it('sends no roomId, and keeps the other properties', () => {
    expect(
      propertiesSentFor({
        name: 'message_sent',
        roomId: '!dm:localhost',
        input: 'keyboard',
        isReply: false,
        mentionCount: 2,
        isBotCommand: false
      })
    ).toEqual({
      input: 'keyboard',
      isReply: false,
      mentionCount: 2,
      isBotCommand: false,
      client: 'react'
    })
  })

  it('sends no toRoomId, and keeps the other properties', () => {
    const properties = propertiesSentFor({
      name: 'message_forwarded',
      roomId: '!from:localhost',
      toRoomId: '!to:localhost',
      input: 'pointer'
    })
    expect(properties).not.toHaveProperty('roomId')
    expect(properties).not.toHaveProperty('toRoomId')
    expect(properties).toEqual({ input: 'pointer', client: 'react' })
  })

  it('keeps no room id in the batch whatever the event', () => {
    const { analytics, sent } = setup()
    analytics.setConsent(true)
    analytics.track({
      name: 'room_link_copied',
      roomId: '!a:localhost',
      input: 'pointer'
    })
    analytics.track({ name: 'room_list_filtered', input: 'keyboard' })
    jest.advanceTimersByTime(1000)
    expect(JSON.stringify(sent[0]?.init.body)).not.toContain('!a:localhost')
    expect(JSON.stringify(sent[0]?.init.body)).not.toContain('roomId')
  })
})

/*
 * Need of 2026-12-15: PostHog tells Twake Chat React from the Flutter client.
 * Every event on the wire, tracked or page view, carries the property
 * `client: "react"`. An event property of the same key never overrides it.
 */
describe('HttpAnalytics, the client is named', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    localStorage.clear()
  })
  afterEach(() => {
    jest.useRealTimers()
    localStorage.clear()
  })

  const eventsSent = (
    send: (analytics: HttpAnalytics) => void
  ): Body['events'] => {
    const { analytics, sent } = setup()
    analytics.setConsent(true)
    send(analytics)
    jest.advanceTimersByTime(1000)
    return (sent[0]?.init.body as Body).events
  }

  it('a tracked event carries client "react" beside its own properties', () => {
    const [event] = eventsSent(analytics => {
      analytics.track({ name: 'room_list_filtered', input: 'keyboard' })
    })

    expect(event?.properties).toEqual({ input: 'keyboard', client: 'react' })
  })

  it('a page view carries client "react"', () => {
    const [event] = eventsSent(analytics => {
      analytics.page('/rooms/:roomId')
    })

    expect(event?.name).toBe('page_viewed')
    expect(event?.properties).toEqual({ client: 'react' })
  })

  it('every event of a batch carries it', () => {
    const events = eventsSent(analytics => {
      analytics.track({ name: 'room_list_filtered', input: 'keyboard' })
      analytics.page('/rooms/:roomId')
      analytics.track({ name: 'room_list_filtered', input: 'pointer' })
    })

    expect(events.map(({ properties }) => properties)).toEqual([
      expect.objectContaining({ client: 'react' }),
      expect.objectContaining({ client: 'react' }),
      expect.objectContaining({ client: 'react' })
    ])
  })
})
