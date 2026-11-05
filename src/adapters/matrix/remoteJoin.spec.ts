import { createClient, type Room, SlidingSyncEvent } from 'matrix-js-sdk'
import { type Logger } from 'matrix-js-sdk/lib/logger'
import {
  SlidingSync,
  type MSC3575RoomData
} from 'matrix-js-sdk/lib/sliding-sync'
import { SlidingSyncSdk } from 'matrix-js-sdk/lib/sliding-sync-sdk'

import { hasHistoryBeyond } from './readMessages'
import { catchUpRemoteJoin, MEMBERS_TRIES } from './remoteJoin'

const ME = '@me:twake.app'
const ROOM_ID = '!remote'

const quiet: Logger = {
  trace: () => undefined,
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
  getChild: () => quiet
}

const event = (
  type: string,
  content: Record<string, unknown>,
  stateKey?: string
): MSC3575RoomData['timeline'][number] => ({
  type,
  sender: ME,
  event_id: `$${type}`,
  origin_server_ts: 1,
  content,
  ...(stateKey !== undefined && { state_key: stateKey })
})

type Members = jest.Mock<Promise<{ joined: Record<string, object> }>>

/** The room the SDK makes of one room data of the sliding sync. */
async function roomAfter(
  data: Partial<MSC3575RoomData>,
  members: Members = jest.fn(() => Promise.resolve({ joined: {} }))
): Promise<Room | null> {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  client.getJoinedRoomMembers = members as never
  const slidingSync = new SlidingSync(
    'https://matrix.twake.app',
    new Map(),
    {},
    client,
    30_000
  )
  new SlidingSyncSdk(slidingSync, client, {}, { logger: quiet })
  catchUpRemoteJoin(client, slidingSync, 0)
  await slidingSync.emitPromised(SlidingSyncEvent.RoomData, ROOM_ID, {
    initial: true,
    required_state: [],
    joined_count: 1,
    ...data
  } as MSC3575RoomData)
  return client.getRoom(ROOM_ID)
}

async function historyAfter(
  data: Partial<MSC3575RoomData>
): Promise<boolean | undefined> {
  const timeline = (await roomAfter(data))?.getLiveTimeline()
  return timeline && hasHistoryBeyond(timeline)
}

const join = event('m.room.member', { membership: 'join' }, ME)
// What Synapse answers right after the join of a room of another server
// (two federated Synapse, 2026-11-05): the join alone, not limited
const REMOTE_JOIN = { limited: false, prev_batch: 't1', timeline: [join] }

describe('catchUpRemoteJoin, the history', () => {
  it('reads the history before a join over federation', async () => {
    expect(await historyAfter(REMOTE_JOIN)).toBe(true)
  })

  it('ends a history that starts in the timeline', async () => {
    expect(
      await historyAfter({
        limited: false,
        prev_batch: 't1',
        timeline: [event('m.room.create', {}, ''), join]
      })
    ).toBe(false)
  })

  it('has no history without a token', async () => {
    expect(await historyAfter({ limited: false, timeline: [join] })).toBe(false)
  })
})

describe('catchUpRemoteJoin, the members', () => {
  const three = { joined: { [ME]: {}, '@a:b': {}, '@c:d': {} } }

  it('counts the members once the server has them all', async () => {
    // Synapse counts the user alone while it fetches the members (faster
    // joins), and never sends the room again once it has them
    const members: Members = jest.fn(() => Promise.resolve(three))
    const room = await roomAfter(REMOTE_JOIN, members)

    await waitFor(() => room?.getJoinedMemberCount() === 3)
    expect(members).toHaveBeenCalledWith(ROOM_ID)
  })

  it('asks again when the server does not answer in time', async () => {
    const members: Members = jest
      .fn()
      .mockRejectedValueOnce(new Error('504'))
      .mockResolvedValueOnce(three)
    const room = await roomAfter(REMOTE_JOIN, members)

    await waitFor(() => room?.getJoinedMemberCount() === 3)
    expect(members).toHaveBeenCalledTimes(2)
  })

  it('gives up after half an hour of tries', async () => {
    const members: Members = jest.fn(() => Promise.reject(new Error('504')))
    await roomAfter(REMOTE_JOIN, members)

    await waitFor(() => members.mock.calls.length >= MEMBERS_TRIES)
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(members).toHaveBeenCalledTimes(MEMBERS_TRIES)
  })

  it('leaves the count of any other room to the sync', async () => {
    const members: Members = jest.fn(() => Promise.resolve(three))
    await roomAfter(
      { limited: true, prev_batch: 't1', timeline: [join] },
      members
    )
    await new Promise(resolve => setTimeout(resolve, 10))

    expect(members).not.toHaveBeenCalled()
  })
})

async function waitFor(check: () => boolean): Promise<void> {
  for (let i = 0; i < 500 && !check(); i += 1)
    await new Promise(resolve => setTimeout(resolve, 2))
  expect(check()).toBe(true)
}
