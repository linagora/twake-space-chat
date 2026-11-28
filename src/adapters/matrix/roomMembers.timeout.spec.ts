import {
  createClient,
  type MatrixClient,
  MatrixEvent,
  Room
} from 'matrix-js-sdk'

import { REQUEST_TIMEOUT_MS } from '@/adapters/http'

import { MatrixRoomManagement } from './MatrixRoomManagement'
import {
  readBannedMembers,
  readFollowRequests,
  readMembers
} from './roomMembers'

// Issue #1361 (twake-frontperf, 2026-11-20): `GET /rooms/{id}/members` had no
// time limit and the SDK memoises the promise of `loadMembersIfNeeded` until
// it fails: one request held by the network kept the Members tab empty, then
// every later opening awaited the same promise, after the network was back.
//
// The need, as Clément decided after the review of the branch (2026-11-28):
// - the members request gives up after the time limit of the adapters
//   (REQUEST_TIMEOUT_MS); a failed or timed-out load is not kept: the next
//   load asks the server again and gets the members;
// - by DEFAULT, a failed or timed-out load gives the members already known,
//   as on origin/main: the ~20 screens and use cases that read the members
//   (room info, mentions, calls, search, profile, bans, follow requests…)
//   never go empty because /members failed;
// - STRICT (`{ strict: true }`, the Members tab alone) rejects instead, so
//   that the tab says it could not load and offers « Retry »; strict never
//   reports a partial list as complete;
// - loads of one room at the same time share one /members request.
//
// Only the network is faked: a real client of the SDK, a real room loaded
// lazily as sliding sync loads it, and `fetchFn` answering `/members`.

const HOMESERVER = 'https://matrix.twake.app'
const ROOM = '!r:t'
const ALICE = '@alice:t'
const BOB = '@bob:t'
const CAROL = '@carol:t'
const DAN = '@dan:t'

const memberEvent = (
  userId: string,
  membership = 'join'
): Record<string, unknown> => ({
  type: 'm.room.member',
  state_key: userId,
  sender: userId,
  event_id: `$member-${userId.slice(1, 4)}`,
  room_id: ROOM,
  origin_server_ts: 1,
  content: { membership, displayname: userId.slice(1, 4) }
})

/** A request the network holds: it ends only when its caller aborts it. */
const held = (init?: RequestInit): Promise<Response> =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => {
      reject(new DOMException('aborted', 'AbortError'))
    })
  })

const answer = (status: number, body: unknown): Promise<Response> =>
  Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' }
    })
  )

type Server = (init?: RequestInit) => Promise<Response>

/**
 * Alice's client and room, where only Alice is known yet; `/members` is
 * answered by the servers given, one per request, the last one repeated.
 */
async function aliceIn(...servers: Server[]): Promise<{
  client: MatrixClient
  room: Room
  membersRequests: () => number
}> {
  let requests = 0
  const client = createClient({
    baseUrl: HOMESERVER,
    userId: ALICE,
    accessToken: 'token',
    fetchFn: (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input)
      if (!url.includes('/members'))
        return Promise.reject(new Error(`not faked: ${url}`))
      const server = servers.at(Math.min(requests, servers.length - 1))
      requests += 1
      return server ? server(init) : Promise.reject(new Error('no server'))
    }
  })
  const room = new Room(ROOM, client, ALICE, { lazyLoadMembers: true })
  await room.addLiveEvents([new MatrixEvent(memberEvent(ALICE))], {
    addToState: true
  })
  room.updateMyMembership('join')
  jest
    .spyOn(client, 'getRoom')
    .mockImplementation(id => (id === ROOM ? room : null))
  return { client, room, membersRequests: () => requests }
}

/** The full list: Bob joined, Carol banned, Dan knocking. */
const everyone = (): Promise<Response> =>
  answer(200, {
    chunk: [
      memberEvent(ALICE),
      memberEvent(BOB),
      memberEvent(CAROL, 'ban'),
      memberEvent(DAN, 'knock')
    ]
  })

const refused = (): Promise<Response> =>
  answer(503, { errcode: 'M_UNKNOWN', error: 'Service unavailable' })

/** A refusal that arrives `ms` after the request. */
const refusedAfter =
  (ms: number): Server =>
  () =>
    new Promise(resolve => {
      setTimeout(() => {
        resolve(refused())
      }, ms)
    })

/** The full list, answered `ms` after the request. */
const everyoneAfter =
  (ms: number): Server =>
  () =>
    new Promise(resolve => {
      setTimeout(() => {
        resolve(everyone())
      }, ms)
    })

const idsOf = (members: readonly { userId: string }[]): string[] =>
  members.map(member => member.userId).sort()

/**
 * Watches a load from now on: `outcome()` says how it ended, or `pending`
 * while it has not.
 */
function watch(load: Promise<unknown>): { outcome: () => string } {
  let state = 'pending'
  void (async () => {
    try {
      await load
      state = 'resolved'
    } catch {
      state = 'rejected'
    }
  })()
  return { outcome: () => state }
}

beforeEach(() => {
  jest.useFakeTimers()
})

afterEach(() => {
  jest.useRealTimers()
})

describe('the members of a room when /members hangs or fails: by default, the members already known (#1361)', () => {
  it('gives the members already known once the members request exceeds the time limit', async () => {
    const { client } = await aliceIn(held)

    const members = new MatrixRoomManagement(client).fetchMembers(ROOM)
    const membersLoad = watch(members)
    await jest.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1_000)

    expect(membersLoad.outcome()).toBe('resolved')
    expect(idsOf(await members)).toEqual([ALICE])
  })

  it('gives the members already known when the server refuses the members request', async () => {
    const { client } = await aliceIn(refused)

    const members = new MatrixRoomManagement(client).fetchMembers(ROOM)
    const membersLoad = watch(members)
    await jest.advanceTimersByTimeAsync(0)

    expect(membersLoad.outcome()).toBe('resolved')
    expect(idsOf(await members)).toEqual([ALICE])
  })

  it('gives every member when the members request succeeds', async () => {
    const { client } = await aliceIn(everyone)

    const members = readMembers(client, ROOM)
    await jest.advanceTimersByTimeAsync(0)

    expect(idsOf(await members)).toEqual([ALICE, BOB])
  })

  it('asks the server again on the next load after a timed-out one, and gets every member', async () => {
    const { client, membersRequests } = await aliceIn(held, everyone)
    const first = readMembers(client, ROOM)
    const firstLoad = watch(first)
    await jest.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1_000)
    expect(firstLoad.outcome()).toBe('resolved')

    const members = readMembers(client, ROOM)
    await jest.advanceTimersByTimeAsync(0)

    expect(idsOf(await members)).toEqual([ALICE, BOB])
    expect(membersRequests()).toBe(2)
  })

  it('asks the server again on the next load after a refused one, and gets every member', async () => {
    const { client, membersRequests } = await aliceIn(refused, everyone)
    await readMembers(client, ROOM).catch(() => null)

    expect(idsOf(await readMembers(client, ROOM))).toEqual([ALICE, BOB])
    expect(membersRequests()).toBe(2)
  })

  it('gives the banned members already known (none) when the members request fails, rather than failing', async () => {
    const { client } = await aliceIn(refused)

    const banned = readBannedMembers(client, ROOM)
    const bannedLoad = watch(banned)
    await jest.advanceTimersByTimeAsync(0)

    expect(bannedLoad.outcome()).toBe('resolved')
    expect(await banned).toEqual([])
  })

  it('gives the banned members once the members request succeeds', async () => {
    const { client } = await aliceIn(everyone)

    expect(idsOf(await readBannedMembers(client, ROOM))).toEqual([CAROL])
  })

  it('gives the follow requests already known (none) when the members request times out, rather than failing', async () => {
    const { client } = await aliceIn(held)

    const requests = readFollowRequests(client, ROOM)
    const requestsLoad = watch(requests)
    await jest.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1_000)

    expect(requestsLoad.outcome()).toBe('resolved')
    expect(await requests).toEqual([])
  })

  it('gives the follow requests once the members request succeeds', async () => {
    const { client } = await aliceIn(everyone)

    expect(idsOf(await readFollowRequests(client, ROOM))).toEqual([DAN])
  })
})

describe('the members of a room, strict (the Members tab): a failure is a failure (#1361)', () => {
  it('rejects when the server refuses the members request, not showing the known ones as all', async () => {
    const { client } = await aliceIn(refused)

    const members = new MatrixRoomManagement(client).fetchMembers(ROOM, {
      strict: true
    })
    const membersLoad = watch(members)
    await jest.advanceTimersByTimeAsync(0)

    expect(membersLoad.outcome()).toBe('rejected')
  })

  it('rejects once the members request exceeds the time limit', async () => {
    const { client } = await aliceIn(held)

    const members = new MatrixRoomManagement(client).fetchMembers(ROOM, {
      strict: true
    })
    const membersLoad = watch(members)
    await jest.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1_000)

    expect(membersLoad.outcome()).toBe('rejected')
  })

  it('gives every member when the members request succeeds', async () => {
    const { client } = await aliceIn(everyone)

    const members = readMembers(client, ROOM, { strict: true })
    await jest.advanceTimersByTimeAsync(0)

    expect(idsOf(await members)).toEqual([ALICE, BOB])
  })

  it('asks the server again after a failed strict load, and gets every member', async () => {
    const { client, membersRequests } = await aliceIn(refused, everyone)
    await readMembers(client, ROOM, { strict: true }).catch(() => null)

    expect(idsOf(await readMembers(client, ROOM, { strict: true }))).toEqual([
      ALICE,
      BOB
    ])
    expect(membersRequests()).toBe(2)
  })

  it('rejects for a room whose live state is missing, rather than give the known members as complete', async () => {
    const { client, room } = await aliceIn(everyone)
    jest.spyOn(room.getLiveTimeline(), 'getState').mockReturnValue(undefined)

    const members = readMembers(client, ROOM, { strict: true })
    const membersLoad = watch(members)
    await jest.advanceTimersByTimeAsync(0)

    expect(membersLoad.outcome()).toBe('rejected')
  })
})

describe('loads of one room at the same time (#1361)', () => {
  it('share one members request', async () => {
    const { client, membersRequests } = await aliceIn(everyone)

    const loads = Promise.all([
      readMembers(client, ROOM),
      readMembers(client, ROOM, { strict: true }),
      readBannedMembers(client, ROOM),
      readFollowRequests(client, ROOM)
    ])
    await jest.advanceTimersByTimeAsync(0)
    const [members, strict, banned, knocking] = await loads

    expect(membersRequests()).toBe(1)
    expect(idsOf(members)).toEqual([ALICE, BOB])
    expect(idsOf(strict)).toEqual([ALICE, BOB])
    expect(idsOf(banned)).toEqual([CAROL])
    expect(idsOf(knocking)).toEqual([DAN])
  })

  it('share one failed request: the strict load rejects, the others get the members already known', async () => {
    const { client, membersRequests } = await aliceIn(refusedAfter(1_000))

    const lenient = readMembers(client, ROOM)
    const lenientLoad = watch(lenient)
    const strictLoad = watch(readMembers(client, ROOM, { strict: true }))
    await jest.advanceTimersByTimeAsync(1_000)

    expect(strictLoad.outcome()).toBe('rejected')
    expect(lenientLoad.outcome()).toBe('resolved')
    expect(idsOf(await lenient)).toEqual([ALICE])
    expect(membersRequests()).toBe(1)
  })

  // The race the review found (2026-11-28): one load fails while another of
  // the same room is still waiting for its answer; that answer, a success,
  // must not be dropped and the members already known reported as all.
  it('never gives a strict load the members already known as all when a load at the same time failed first', async () => {
    const { client } = await aliceIn(refused, everyoneAfter(1_000), everyone)

    const loads = [
      readMembers(client, ROOM, { strict: true }),
      readMembers(client, ROOM, { strict: true })
    ]
    const settled = Promise.allSettled(loads)
    await jest.advanceTimersByTimeAsync(1_000)

    const outcomes = (await settled).map(result =>
      result.status === 'fulfilled' ? idsOf(result.value).join() : 'rejected'
    )

    // Each load either says it failed or gives every member
    for (const outcome of outcomes)
      expect(['rejected', [ALICE, BOB].join()]).toContain(outcome)
  })

  it('after a shared request failed, the next load gets every member and the one after it asks nothing more', async () => {
    const { client, membersRequests } = await aliceIn(
      refusedAfter(1_000),
      everyone
    )
    const first = Promise.allSettled([
      readMembers(client, ROOM),
      readMembers(client, ROOM, { strict: true })
    ])
    await jest.advanceTimersByTimeAsync(1_000)
    await first

    const again = readMembers(client, ROOM, { strict: true })
    await jest.advanceTimersByTimeAsync(0)
    expect(idsOf(await again)).toEqual([ALICE, BOB])

    // The success is kept: the room is loaded, nothing to ask again
    const after = readMembers(client, ROOM, { strict: true })
    await jest.advanceTimersByTimeAsync(0)
    expect(idsOf(await after)).toEqual([ALICE, BOB])
    expect(membersRequests()).toBe(2)
  })
})
