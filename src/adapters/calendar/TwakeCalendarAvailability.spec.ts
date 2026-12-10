import { describeCalendarAvailabilityContract } from '@/application/ports/contracts/CalendarAvailability.contract'
import { answer } from '@/test/http'

import { TwakeCalendarAvailability } from './TwakeCalendarAvailability'

// The calendar server of Twake Calendar (esn-sabre behind its API): the Cozy
// id of a person by their address, then one batched freebusy for everyone
// asked (twake-calendar-frontend, FreeBusyApi.ts and UserDao.ts).
const API = 'https://calendar-api.twake.test'
const H = 3_600_000
const NOW = Date.UTC(2026, 11, 10, 14, 0)
const iso = (epoch: number): string => new Date(epoch).toISOString()

interface Server {
  /** The busy blocks of an address; an address with none is unknown. */
  busy: Map<string, { start: string; end: string }[]>
  /** Every request: method, path with its query, headers and body. */
  seen: { method: string; url: string; auth: string | null; body: unknown }[]
  /** The status of the freebusy answer. */
  freebusyStatus: number
}

function serve(fetchMock: jest.Mock): Server {
  const server: Server = { busy: new Map(), seen: [], freebusyStatus: 200 }
  fetchMock.mockImplementation((url: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers)
    const body =
      typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : null
    server.seen.push({
      method: init.method ?? 'GET',
      url,
      auth: headers.get('authorization'),
      body
    })
    const path = url.slice(API.length)
    if (path.startsWith('/api/users?email=')) {
      const email = decodeURIComponent(path.split('=')[1] ?? '')
      return Promise.resolve(
        answer(200, server.busy.has(email) ? [{ _id: `id-${email}` }] : [])
      )
    }
    if (path === '/dav/calendars/freebusy') {
      if (server.freebusyStatus !== 200)
        return Promise.resolve(answer(server.freebusyStatus))
      const { users } = body as { users: string[] }
      return Promise.resolve(
        answer(200, {
          users: users.map(id => ({
            id,
            calendars: [
              { id, busy: server.busy.get(id.replace('id-', '')) ?? [] }
            ]
          }))
        })
      )
    }
    return Promise.resolve(answer(404))
  })
  return server
}

describe('TwakeCalendarAvailability', () => {
  const realFetch = global.fetch
  let fetchMock: jest.Mock
  let server: Server
  const make = (
    authorization: () => Promise<string | null> = () =>
      Promise.resolve('Bearer sso-access')
  ): TwakeCalendarAvailability =>
    new TwakeCalendarAvailability(API, authorization)

  beforeEach(() => {
    fetchMock = jest.fn()
    global.fetch = fetchMock
    server = serve(fetchMock)
  })

  afterEach(() => {
    global.fetch = realFetch
  })

  describe('as the port says', () => {
    describeCalendarAvailabilityContract(() => {
      const port = make()
      return Promise.resolve({
        port,
        setBusy: (email, blocks) => {
          server.busy.set(
            email,
            blocks.map(({ start, end }) => ({
              start: iso(start),
              end: iso(end)
            }))
          )
        },
        breakService: () => {
          server.freebusyStatus = 500
        }
      })
    })
  })

  it('finds the Cozy id by address, then asks one freebusy for every person, with the bearer of the SSO', async () => {
    server.busy.set('bob@twake.test', [])
    server.busy.set('carol@twake.test', [])

    await make().busyUntil(['bob@twake.test', 'carol@twake.test'], NOW)

    const lookups = server.seen.filter(request => request.method === 'GET')
    expect(lookups.map(request => request.url).sort()).toEqual([
      `${API}/api/users?email=bob%40twake.test`,
      `${API}/api/users?email=carol%40twake.test`
    ])
    const freebusy = server.seen.filter(request => request.method === 'POST')
    expect(freebusy).toHaveLength(1)
    expect(freebusy[0]?.url).toBe(`${API}/dav/calendars/freebusy`)
    expect((freebusy[0]?.body as { users: string[] }).users.sort()).toEqual([
      'id-bob@twake.test',
      'id-carol@twake.test'
    ])
    for (const request of server.seen) {
      expect(request.auth).toBe('Bearer sso-access')
    }
  })

  it('asks for a window that holds now and runs several hours past it', async () => {
    server.busy.set('bob@twake.test', [])

    await make().busyUntil(['bob@twake.test'], NOW)

    const body = server.seen.find(request => request.method === 'POST')
      ?.body as { start: string; end: string }
    expect(Date.parse(body.start)).toBeLessThanOrEqual(NOW)
    expect(Date.parse(body.end) - NOW).toBeGreaterThanOrEqual(8 * H)
  })

  it('asks no freebusy for addresses the calendar does not know', async () => {
    const until = await make().busyUntil(['nobody@twake.test'], NOW)

    expect(until.get('nobody@twake.test')).toBeNull()
    expect(server.seen.some(request => request.method === 'POST')).toBe(false)
  })

  it('reads the compact UTC times of iCalendar as well as ISO ones', async () => {
    server.busy.set('bob@twake.test', [
      { start: '20261210T133000Z', end: '20261210T150000Z' }
    ])

    const until = await make().busyUntil(['bob@twake.test'], NOW)

    expect(until.get('bob@twake.test')).toBe(Date.UTC(2026, 11, 10, 15, 0))
  })

  it('asks nothing of anyone without a token: no one is busy', async () => {
    server.busy.set('bob@twake.test', [
      { start: iso(NOW - H), end: iso(NOW + H) }
    ])

    const until = await make(() => Promise.resolve(null)).busyUntil(
      ['bob@twake.test'],
      NOW
    )

    expect(until.get('bob@twake.test') ?? null).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not reject on a 401, a CORS refusal or a network error', async () => {
    server.busy.set('bob@twake.test', [
      { start: iso(NOW - H), end: iso(NOW + H) }
    ])
    server.freebusyStatus = 401
    await expect(make().busyUntil(['bob@twake.test'], NOW)).resolves.toEqual(
      expect.any(Map)
    )

    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const until = await make().busyUntil(['bob@twake.test'], NOW)
    expect(until.get('bob@twake.test') ?? null).toBeNull()
  })

  it('reads a freebusy answer of another shape as no one busy', async () => {
    server.busy.set('bob@twake.test', [])
    fetchMock.mockImplementation((url: string) =>
      Promise.resolve(
        url.includes('/api/users')
          ? answer(200, [{ _id: 'id-bob@twake.test' }])
          : answer(200, { users: 'nope' })
      )
    )

    const until = await make().busyUntil(['bob@twake.test'], NOW)

    expect(until.get('bob@twake.test') ?? null).toBeNull()
  })
  describe('a malformed freebusy answer never shows a wrong busy time', () => {
    const BOB = 'bob@twake.test'
    const CAROL = 'carol@twake.test'
    const good = { start: iso(NOW - H), end: iso(NOW + H) }

    /** The freebusy answer is `users`, whatever its shape; both are known. */
    function answerWith(users: unknown): void {
      fetchMock.mockImplementation((url: string) => {
        const email = decodeURIComponent(url.split('=')[1] ?? '')
        return Promise.resolve(
          url.includes('/api/users')
            ? answer(200, [{ _id: `id-${email}` }])
            : answer(200, { users })
        )
      })
    }
    const calendarOf = (id: string, busy: unknown): unknown => ({
      id,
      calendars: [{ id, busy }]
    })

    it('shows nobody busy for a person the answer leaves out, the others keep theirs', async () => {
      answerWith([calendarOf(`id-${CAROL}`, [good])])

      const until = await make().busyUntil([BOB, CAROL], NOW)

      expect(until.get(BOB)).toBeNull()
      expect(until.get(CAROL)).toBe(NOW + H)
    })

    it('ignores a calendar without a busy list, and keeps the others of the person', async () => {
      answerWith([
        {
          id: `id-${BOB}`,
          calendars: [{ id: 'a' }, { id: 'b', busy: 'nope' }, null, 3]
        },
        {
          id: `id-${CAROL}`,
          calendars: [{ id: 'a' }, { id: 'b', busy: [good] }]
        }
      ])

      const until = await make().busyUntil([BOB, CAROL], NOW)

      expect(until.get(BOB)).toBeNull()
      expect(until.get(CAROL)).toBe(NOW + H)
    })

    it('ignores a block that is not an object, and keeps the good ones', async () => {
      answerWith([calendarOf(`id-${BOB}`, [null, 'x', 7, good])])

      expect((await make().busyUntil([BOB], NOW)).get(BOB)).toBe(NOW + H)
    })

    it.each([
      ['no end', { start: iso(NOW - H) }],
      ['no start', { end: iso(NOW + H) }],
      ['a numeric start', { start: NOW - H, end: iso(NOW + H) }],
      ['a numeric end', { start: iso(NOW - H), end: NOW + H }],
      ['a start that is no date', { start: 'soon', end: iso(NOW + H) }],
      ['an end that is no date', { start: iso(NOW - H), end: 'later' }],
      ['a null end', { start: iso(NOW - H), end: null }]
    ])(
      'drops a block with %s: nobody is shown busy by it',
      async (_name, block) => {
        answerWith([calendarOf(`id-${BOB}`, [block])])

        expect((await make().busyUntil([BOB], NOW)).get(BOB)).toBeNull()
      }
    )

    it('drops a malformed block without hiding a good one beside it', async () => {
      answerWith([
        calendarOf(`id-${BOB}`, [
          { start: iso(NOW - H), end: 'later' },
          { start: 'soon', end: iso(NOW + 5 * H) },
          good
        ])
      ])

      expect((await make().busyUntil([BOB], NOW)).get(BOB)).toBe(NOW + H)
    })

    it('ignores a user entry with no id or no calendars list', async () => {
      answerWith([
        { calendars: [{ id: 'a', busy: [good] }] },
        { id: `id-${BOB}` },
        { id: 7, calendars: [{ id: 'a', busy: [good] }] }
      ])

      expect((await make().busyUntil([BOB], NOW)).get(BOB)).toBeNull()
    })
  })
})
