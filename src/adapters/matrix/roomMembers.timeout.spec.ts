import {
  createClient,
  type MatrixClient,
  MatrixEvent,
  Room
} from 'matrix-js-sdk'

import { REQUEST_TIMEOUT_MS } from '@/adapters/http'

import { MatrixRoomManagement } from './MatrixRoomManagement'
import { readMembers } from './roomMembers'

// Issue #1361 (twake-frontperf, 2026-11-20): `GET /rooms/{id}/members` had no
// time limit and the SDK memoises the promise of `loadMembersIfNeeded` until
// it fails: one request held by the network kept the Members tab empty, then
// every later opening awaited the same promise, after the network was back.
// A failure was swallowed and the members already known shown as if they
// were all.
//
// The need: the members request gives up after the time limit of the
// adapters (REQUEST_TIMEOUT_MS) and the load fails, so that the tab can say
// so; a failed or timed-out load is not kept: the next load asks the server
// again and gets the members.
//
// Only the network is faked: a real client of the SDK, a real room loaded
// lazily as sliding sync loads it, and `fetchFn` answering `/members`.

const HOMESERVER = 'https://matrix.twake.app'
const ROOM = '!r:t'
const ALICE = '@alice:t'
const BOB = '@bob:t'

const memberEvent = (userId: string): Record<string, unknown> => ({
  type: 'm.room.member',
  state_key: userId,
  sender: userId,
  event_id: `$member-${userId.slice(1, 4)}`,
  room_id: ROOM,
  origin_server_ts: 1,
  content: { membership: 'join', displayname: userId.slice(1, 4) }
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
async function aliceIn(
  ...servers: Server[]
): Promise<{ client: MatrixClient; membersRequests: () => number }> {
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
  return { client, membersRequests: () => requests }
}

const everyone = (): Promise<Response> =>
  answer(200, { chunk: [memberEvent(ALICE), memberEvent(BOB)] })

const idsOf = (members: readonly { userId: string }[]): string[] =>
  members.map(member => member.userId).sort()

beforeEach(() => {
  jest.useFakeTimers()
})

afterEach(() => {
  jest.useRealTimers()
})

describe('readMembers when /members hangs or fails (#1361)', () => {
  it('fails once the members request exceeds the time limit', async () => {
    const { client } = await aliceIn(held)

    const load = readMembers(client, ROOM)
    const outcome = load.then(
      () => 'resolved',
      () => 'rejected'
    )
    await jest.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1_000)

    await expect(
      Promise.race([outcome, Promise.resolve('pending')])
    ).resolves.toBe('rejected')
  })

  it('asks the server again after a timed-out load and gets the members', async () => {
    const { client, membersRequests } = await aliceIn(held, everyone)
    const first = readMembers(client, ROOM).then(
      () => 'settled',
      () => 'settled'
    )
    await jest.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1_000)
    await expect(
      Promise.race([first, Promise.resolve('pending')])
    ).resolves.toBe('settled')

    const members = readMembers(client, ROOM)
    await jest.advanceTimersByTimeAsync(0)

    expect(idsOf(await members)).toEqual([ALICE, BOB])
    expect(membersRequests()).toBe(2)
  })

  it('fails when the server refuses the members request, not showing the known ones as all', async () => {
    const { client } = await aliceIn(() =>
      answer(503, { errcode: 'M_UNKNOWN', error: 'Service unavailable' })
    )

    const load = readMembers(client, ROOM)
    const outcome = load.then(
      () => 'resolved',
      () => 'rejected'
    )
    await jest.advanceTimersByTimeAsync(0)

    await expect(outcome).resolves.toBe('rejected')
  })

  it('asks the server again after a refused load and gets the members', async () => {
    const { client } = await aliceIn(
      () => answer(503, { errcode: 'M_UNKNOWN', error: 'Service unavailable' }),
      everyone
    )
    await readMembers(client, ROOM).catch(() => null)

    expect(idsOf(await readMembers(client, ROOM))).toEqual([ALICE, BOB])
  })
})

// The fallback of #1361 (commit bfbe6d8c): an action that only looks for one
// member after its main step succeeded (encrypt a room, take an assistant
// out) asks with `orKnown` and gets the members already known when /members
// fails or times out, as before #1361, rather than a rejection that would
// report its main step as failed. The Members tab asks without it and still
// gets the rejection.

const refused = (): Promise<Response> =>
  answer(503, { errcode: 'M_UNKNOWN', error: 'Service unavailable' })

describe('fetchMembers with orKnown, when /members hangs or fails (#1361)', () => {
  it('gives the members already known once the members request exceeds the time limit', async () => {
    const { client } = await aliceIn(held)

    const members = new MatrixRoomManagement(client).fetchMembers(ROOM, {
      orKnown: true
    })
    await jest.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1_000)

    expect(idsOf(await members)).toEqual([ALICE])
  })

  it('gives the members already known when the server refuses the members request', async () => {
    const { client } = await aliceIn(refused)

    const members = new MatrixRoomManagement(client).fetchMembers(ROOM, {
      orKnown: true
    })
    await jest.advanceTimersByTimeAsync(0)

    expect(idsOf(await members)).toEqual([ALICE])
  })

  it('still gives every member when the members request succeeds', async () => {
    const { client } = await aliceIn(everyone)

    const members = readMembers(client, ROOM, { orKnown: true })
    await jest.advanceTimersByTimeAsync(0)

    expect(idsOf(await members)).toEqual([ALICE, BOB])
  })

  it('still asks the server on the next load after a fallback, and gets the members', async () => {
    const { client, membersRequests } = await aliceIn(refused, everyone)
    await readMembers(client, ROOM, { orKnown: true })

    expect(idsOf(await readMembers(client, ROOM))).toEqual([ALICE, BOB])
    expect(membersRequests()).toBe(2)
  })

  it('rejects without the option when the server refuses the members request', async () => {
    const { client } = await aliceIn(refused)

    const outcome = new MatrixRoomManagement(client).fetchMembers(ROOM).then(
      () => 'resolved',
      () => 'rejected'
    )
    await jest.advanceTimersByTimeAsync(0)

    await expect(outcome).resolves.toBe('rejected')
  })

  it('rejects without the option once the members request exceeds the time limit', async () => {
    const { client } = await aliceIn(held)

    const outcome = new MatrixRoomManagement(client).fetchMembers(ROOM).then(
      () => 'resolved',
      () => 'rejected'
    )
    await jest.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1_000)

    await expect(
      Promise.race([outcome, Promise.resolve('pending')])
    ).resolves.toBe('rejected')
  })
})
