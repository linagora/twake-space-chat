// The row of a missed call in the Activity (D682): with a trusted call line
// the row targets the line (a drawn event, so `?event=` and the anchor find
// it), else the ring as D577 had it.
import {
  createClient,
  EventType,
  KnownMembership,
  MatrixEvent,
  Room
} from 'matrix-js-sdk'

import { readActivity } from './readActivity'
import { ME, ROOM_ID } from './testing'

const PIERRE = '@pierre:twake.app'
const BOB = '@bob:twake.app'

const ring = (
  mentions: Record<string, unknown> = { room: true }
): MatrixEvent =>
  new MatrixEvent({
    event_id: '$ring',
    room_id: ROOM_ID,
    sender: PIERRE,
    type: EventType.RTCNotification,
    origin_server_ts: 1_000,
    content: {
      notification_type: 'ring',
      sender_ts: 1_000,
      lifetime: 90_000,
      'm.mentions': mentions
    }
  })

const line = (
  extra: Record<string, unknown> = {},
  sender = PIERRE
): MatrixEvent =>
  new MatrixEvent({
    event_id: '$c',
    room_id: ROOM_ID,
    sender,
    type: 'app.twake.chat.call',
    origin_server_ts: 70_000,
    content: {
      intent: 'audio',
      started_ts: 1_000,
      ended_ts: 30_000,
      ...extra,
      'm.relates_to': { rel_type: 'm.reference', event_id: '$ring' }
    }
  })

async function activityOf(
  ...events: MatrixEvent[]
): Promise<ReturnType<typeof readActivity>> {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  Object.assign(client, { clientOpts: { threadSupport: true } })
  const room = new Room(ROOM_ID, client, ME)
  await room.addLiveEvents(events, { addToState: false })
  jest.spyOn(room, 'getMyMembership').mockReturnValue(KnownMembership.Join)
  jest.spyOn(client, 'getRooms').mockReturnValue([room])
  return readActivity(client, () => new Map())
}

describe('readActivity, missed calls and the call line', () => {
  it('targets the ring when no line exists (D577)', async () => {
    const { missedCalls } = await activityOf(ring())
    expect(missedCalls).toMatchObject([
      { eventId: '$ring', callerId: PIERRE, calledAt: 1_000 }
    ])
  })

  it('targets the line of the call, with the caller and the time of the ring', async () => {
    const { missedCalls } = await activityOf(ring(), line())
    expect(missedCalls).toHaveLength(1)
    expect(missedCalls[0]).toMatchObject({
      eventId: '$c',
      callerId: PIERRE,
      calledAt: 1_000
    })
  })

  it('targets the line of a call taken by someone else: it is still missed for the user', async () => {
    const { missedCalls } = await activityOf(
      ring(),
      line({ answered_ts: 5_000, ended_ts: 9_000 })
    )
    expect(missedCalls).toMatchObject([{ eventId: '$c' }])
  })

  it('keeps targeting the ring when the line was written by another person', async () => {
    const { missedCalls } = await activityOf(ring(), line({}, BOB))
    expect(missedCalls).toMatchObject([{ eventId: '$ring' }])
  })

  it('has no row for a ring D577 does not list, line or not', async () => {
    const aimedAtBob = { user_ids: [BOB] }
    expect((await activityOf(ring(aimedAtBob), line())).missedCalls).toEqual([])
    expect(
      (await activityOf(ring(aimedAtBob), line({ answered_ts: 5_000 })))
        .missedCalls
    ).toEqual([])
  })
})
