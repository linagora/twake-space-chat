import { createClient, SlidingSyncEvent } from 'matrix-js-sdk'
import { type Logger } from 'matrix-js-sdk/lib/logger'
import {
  SlidingSync,
  type MSC3575RoomData
} from 'matrix-js-sdk/lib/sliding-sync'
import { SlidingSyncSdk } from 'matrix-js-sdk/lib/sliding-sync-sdk'

import { keepHistoryToken } from './historyToken'
import { hasHistoryBeyond } from './readMessages'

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

/** What the SDK makes of one room data of the sliding sync. */
async function historyAfter(
  data: Partial<MSC3575RoomData>
): Promise<boolean | undefined> {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  const slidingSync = new SlidingSync(
    'https://matrix.twake.app',
    new Map(),
    {},
    client,
    30_000
  )
  new SlidingSyncSdk(slidingSync, client, {}, { logger: quiet })
  keepHistoryToken(client, slidingSync)
  await slidingSync.emitPromised(SlidingSyncEvent.RoomData, ROOM_ID, {
    initial: true,
    required_state: [],
    ...data
  } as MSC3575RoomData)
  const timeline = client.getRoom(ROOM_ID)?.getLiveTimeline()
  return timeline && hasHistoryBeyond(timeline)
}

const join = event('m.room.member', { membership: 'join' }, ME)

describe('keepHistoryToken', () => {
  it('reads the history before a join over federation', async () => {
    // What Synapse answers right after the join of a room of another server
    // (two federated Synapse, 2026-11-05): the join alone, not limited
    expect(
      await historyAfter({ limited: false, prev_batch: 't1', timeline: [join] })
    ).toBe(true)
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
