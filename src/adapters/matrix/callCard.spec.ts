// The call card is the root of the call thread (asked by Clément,
// 2026-11-25; updates D105, D577, D682). In a channel, whoever starts a call
// sends the root marked `app.twake.chat.call_thread` (D105), then rings
// (MSC4075); at the end the caller writes `app.twake.chat.call` (D682). The
// reader sees ONE card, the root: while the call goes on it says so (incoming
// for the others, outgoing for the caller), with no « Missed »; once over,
// « Missed » for one who never joined, the duration for one who did, and
// « Canceled » or the duration for the caller. The ring and the call line of
// that call are no longer listed of their own: the root carries them, with
// its thread summary still under it. A root is the root of a call when the
// ring has the same sender and came within 30 s of it. In a channel a missed
// call counts (unread, mention, Activity) only once the call is over.
//
// Shape chosen here (the brief's proposal): `Message.call` on the root, and
// `CallLine.outcome` gains 'ongoing'.
import {
  createClient,
  EventType,
  KnownMembership,
  MatrixEvent,
  Room
} from 'matrix-js-sdk'

import { readActivity } from './readActivity'
import { readMainState } from './readMainState'
import { readMessages } from './readMessages'
import { makeEvent, makeRoom, ME, ROOM_ID } from './testing'

const PIERRE = '@pierre:twake.app'
const BOB = '@bob:twake.app'
const HOUR = 60 * 60 * 1000

/** The root of the thread of a call (D105), as the app sends it. */
const callRoot = (id: string, sender: string, at: number): MatrixEvent =>
  new MatrixEvent({
    event_id: id,
    room_id: ROOM_ID,
    sender,
    type: EventType.RoomMessage,
    origin_server_ts: at,
    content: {
      msgtype: 'm.text',
      body: 'Meeting started',
      'm.mentions': {},
      'app.twake.chat.call_thread': {}
    }
  })

/** The ring of the whole room (MSC4075), a video call of a minute. */
const ring = (id: string, sender: string, at: number): MatrixEvent =>
  new MatrixEvent({
    event_id: id,
    room_id: ROOM_ID,
    sender,
    type: EventType.RTCNotification,
    origin_server_ts: at,
    content: {
      notification_type: 'ring',
      sender_ts: at,
      lifetime: 60_000,
      'm.mentions': { room: true },
      'm.call.intent': 'video'
    }
  })

/** A device of `sender` in the call of the room, or out of it. */
const member = (sender: string, at: number, isIn: boolean): MatrixEvent =>
  new MatrixEvent({
    event_id: `$member${sender}${String(at)}${String(isIn)}`,
    room_id: ROOM_ID,
    sender,
    type: EventType.GroupCallMemberPrefix,
    state_key: `_${sender}_DEVICE`,
    origin_server_ts: at,
    content: isIn
      ? {
          application: 'm.call',
          call_id: '',
          device_id: 'DEVICE',
          created_ts: at,
          expires: HOUR
        }
      : {}
  })

/** The call event the caller writes when leaving (D682). */
const callLine = (
  id: string,
  sender: string,
  ringId: string,
  content: Record<string, unknown>
): MatrixEvent =>
  new MatrixEvent({
    event_id: id,
    room_id: ROOM_ID,
    sender,
    type: 'app.twake.chat.call',
    origin_server_ts: Number(content.ended_ts),
    content: {
      intent: 'video',
      ...content,
      'm.relates_to': { rel_type: 'm.reference', event_id: ringId }
    }
  })

async function channelWith(...events: MatrixEvent[]): Promise<Room> {
  const room = makeRoom()
  await room.addLiveEvents(events, { addToState: true })
  return room
}

/** Pierre started the call `ago` ms ago in a channel: root, his device, ring. */
const pierreStarted = (ago: number): MatrixEvent[] => {
  const start = Date.now() - ago
  return [
    callRoot('$root', PIERRE, start),
    member(PIERRE, start + 500, true),
    ring('$ring', PIERRE, start + 1_000)
  ]
}

const shown = (room: Room): { id: string; call: unknown }[] =>
  readMessages(room, ME).map(({ id, call }) => ({ id, call }))

const TEN_MINUTES = 10 * 60_000
/** When Pierre left his call, 5 minutes after he started it. */
const PIERRE_LEFT = 5 * 60_000

/**
 * Pierre started a call 10 minutes ago, Bob took it, Pierre left 5 minutes
 * later and wrote its line (D682); Bob is still in the call.
 */
const pierreLeftBobStays = (start: number): MatrixEvent[] => [
  callRoot('$root', PIERRE, start),
  member(PIERRE, start + 500, true),
  ring('$ring', PIERRE, start + 1_000),
  member(BOB, start + 3_000, true),
  member(PIERRE, start + PIERRE_LEFT, false),
  callLine('$line', PIERRE, '$ring', {
    started_ts: start + 1_000,
    answered_ts: start + 3_000,
    ended_ts: start + PIERRE_LEFT
  })
]

describe('the card of a call, root of its thread, while the call goes on', () => {
  it('says the call goes on, incoming, to one who is not the caller', async () => {
    const room = await channelWith(...pierreStarted(90_000))

    expect(readMessages(room, ME)).toMatchObject([
      {
        id: '$root',
        isCallThreadRoot: true,
        call: { direction: 'incoming', isVideo: true, outcome: 'ongoing' }
      }
    ])
  })

  it('shows no « Missed » once the ring is over, the call still on', async () => {
    // The ring lasted a minute and a half ago; Pierre is still in the call
    const room = await channelWith(...pierreStarted(90_000))

    expect(shown(room).map(({ id }) => id)).toEqual(['$root'])
    expect(
      readMessages(room, ME).some(({ call }) => call?.outcome === 'missed')
    ).toBe(false)
  })

  it('says the call goes on while the ring still rings', async () => {
    const room = await channelWith(...pierreStarted(5_000))

    expect(shown(room)).toEqual([
      {
        id: '$root',
        call: { direction: 'incoming', isVideo: true, outcome: 'ongoing' }
      }
    ])
  })

  it('says the call goes on, outgoing, to the caller', async () => {
    const start = Date.now() - 90_000
    const room = await channelWith(
      callRoot('$root', ME, start),
      member(ME, start + 500, true),
      ring('$ring', ME, start + 1_000)
    )

    expect(readMessages(room, ME)).toMatchObject([
      {
        id: '$root',
        isOwn: true,
        call: { direction: 'outgoing', outcome: 'ongoing' }
      }
    ])
  })

  it('says the call goes on to one who is in it too', async () => {
    const events = pierreStarted(90_000)
    const room = await channelWith(
      ...events,
      member(ME, Date.now() - 60_000, true)
    )

    expect(shown(room)).toEqual([
      {
        id: '$root',
        call: { direction: 'incoming', isVideo: true, outcome: 'ongoing' }
      }
    ])
  })

  it('keeps the summary of its thread under it', async () => {
    const events = pierreStarted(90_000)
    const room = await channelWith(...events)
    const thread = room.createThread('$root', events[0], [], false)
    thread.addEvents(
      [makeEvent('$said', PIERRE, 'Can you hear me', '$root', Date.now())],
      false
    )

    expect(readMessages(room, ME)).toMatchObject([
      {
        id: '$root',
        call: { outcome: 'ongoing' },
        thread: { threadId: '$root', replyCount: 1 }
      }
    ])
  })
})

describe('the card of a call, root of its thread, once the call is over', () => {
  /** Pierre's call, started 10 minutes ago, ended 5 minutes ago. */
  const START = (): number => Date.now() - 10 * 60_000
  const ended = (start: number): MatrixEvent =>
    member(PIERRE, start + 5 * 60_000, false)

  it('is « Missed » for one who never joined, its ring not listed of its own', async () => {
    const start = START()
    const room = await channelWith(
      callRoot('$root', PIERRE, start),
      member(PIERRE, start + 500, true),
      ring('$ring', PIERRE, start + 1_000),
      ended(start)
    )

    expect(shown(room)).toEqual([
      {
        id: '$root',
        call: { direction: 'incoming', isVideo: true, outcome: 'missed' }
      }
    ])
  })

  it('is « Missed » for one who never joined a call others took, the call line not listed of its own', async () => {
    const start = START()
    const room = await channelWith(
      callRoot('$root', PIERRE, start),
      member(PIERRE, start + 500, true),
      ring('$ring', PIERRE, start + 1_000),
      member(BOB, start + 3_000, true),
      // Bob leaves too: nobody is left in the call, it is over
      member(BOB, start + 5 * 60_000 - 1_000, false),
      ended(start),
      callLine('$line', PIERRE, '$ring', {
        started_ts: start + 1_000,
        answered_ts: start + 3_000,
        ended_ts: start + 5 * 60_000
      })
    )

    expect(shown(room)).toEqual([
      {
        id: '$root',
        call: { direction: 'incoming', isVideo: true, outcome: 'missed' }
      }
    ])
  })

  it('is incoming with its duration for one who joined it', async () => {
    const start = START()
    const room = await channelWith(
      callRoot('$root', PIERRE, start),
      member(PIERRE, start + 500, true),
      ring('$ring', PIERRE, start + 1_000),
      member(ME, start + 4_000, true),
      member(ME, start + 5 * 60_000 - 1_000, false),
      ended(start),
      callLine('$line', PIERRE, '$ring', {
        started_ts: start + 1_000,
        answered_ts: start + 4_000,
        ended_ts: start + 4_000 + 120_000
      })
    )

    expect(shown(room)).toEqual([
      {
        id: '$root',
        call: {
          direction: 'incoming',
          isVideo: true,
          outcome: 'answered',
          durationMs: 120_000
        }
      }
    ])
  })

  it('is outgoing with its duration for the caller of an answered call', async () => {
    const start = START()
    const room = await channelWith(
      callRoot('$root', ME, start),
      member(ME, start + 500, true),
      ring('$ring', ME, start + 1_000),
      member(PIERRE, start + 4_000, true),
      member(ME, start + 5 * 60_000, false),
      member(PIERRE, start + 5 * 60_000, false),
      callLine('$line', ME, '$ring', {
        started_ts: start + 1_000,
        answered_ts: start + 4_000,
        ended_ts: start + 4_000 + 90_000
      })
    )

    expect(shown(room)).toEqual([
      {
        id: '$root',
        call: {
          direction: 'outgoing',
          isVideo: true,
          outcome: 'answered',
          durationMs: 90_000
        }
      }
    ])
  })

  it('is « Canceled » for the caller of a call nobody answered', async () => {
    const start = START()
    const room = await channelWith(
      callRoot('$root', ME, start),
      member(ME, start + 500, true),
      ring('$ring', ME, start + 1_000),
      member(ME, start + 70_000, false),
      callLine('$line', ME, '$ring', {
        started_ts: start + 1_000,
        ended_ts: start + 70_000
      })
    )

    expect(shown(room)).toEqual([
      {
        id: '$root',
        call: { direction: 'outgoing', isVideo: true, outcome: 'canceled' }
      }
    ])
  })

  it('keeps an earlier card « Missed » while a later call goes on under a newer card', async () => {
    const earlier = Date.now() - 2 * HOUR
    const later = Date.now() - 90_000
    const room = await channelWith(
      callRoot('$first', PIERRE, earlier),
      ring('$firstRing', PIERRE, earlier + 1_000),
      makeEvent('$between', BOB, 'See you later', undefined, earlier + HOUR),
      callRoot('$second', BOB, later),
      member(BOB, later + 500, true),
      ring('$secondRing', BOB, later + 1_000)
    )

    expect(shown(room)).toEqual([
      {
        id: '$first',
        call: { direction: 'incoming', isVideo: true, outcome: 'missed' }
      },
      { id: '$between', call: undefined },
      {
        id: '$second',
        call: { direction: 'incoming', isVideo: true, outcome: 'ongoing' }
      }
    ])
  })
})

// The call goes on while anyone is in it (Clément, 2026-11-25): the line the
// caller writes when leaving does not end it for the others
describe('the card of a call whose caller left, someone still in it', () => {
  it('still says the call goes on, incoming, to one who never joined, the line not listed of its own', async () => {
    const room = await channelWith(
      ...pierreLeftBobStays(Date.now() - TEN_MINUTES)
    )

    expect(shown(room)).toEqual([
      {
        id: '$root',
        call: { direction: 'incoming', isVideo: true, outcome: 'ongoing' }
      }
    ])
  })

  it('still says the call goes on to one who joined and left, not its duration', async () => {
    const start = Date.now() - TEN_MINUTES
    const room = await channelWith(
      ...pierreLeftBobStays(start),
      member(ME, start + 4_000, true),
      member(ME, start + 2 * 60_000, false)
    )

    expect(shown(room)).toEqual([
      {
        id: '$root',
        call: { direction: 'incoming', isVideo: true, outcome: 'ongoing' }
      }
    ])
  })

  it('still says the call goes on, outgoing, to the caller who left it', async () => {
    const start = Date.now() - TEN_MINUTES
    const room = await channelWith(
      callRoot('$root', ME, start),
      member(ME, start + 500, true),
      ring('$ring', ME, start + 1_000),
      member(PIERRE, start + 4_000, true),
      member(ME, start + PIERRE_LEFT, false),
      callLine('$line', ME, '$ring', {
        started_ts: start + 1_000,
        answered_ts: start + 4_000,
        ended_ts: start + PIERRE_LEFT
      })
    )

    expect(shown(room)).toEqual([
      {
        id: '$root',
        call: { direction: 'outgoing', isVideo: true, outcome: 'ongoing' }
      }
    ])
  })

  it('is « Missed » for one who never joined once the last one left too', async () => {
    const start = Date.now() - TEN_MINUTES
    const room = await channelWith(
      ...pierreLeftBobStays(start),
      member(BOB, start + 7 * 60_000, false)
    )

    expect(shown(room)).toEqual([
      {
        id: '$root',
        call: { direction: 'incoming', isVideo: true, outcome: 'missed' }
      }
    ])
  })

  it('is incoming with the duration of the line for one who joined, once the last one left too', async () => {
    const start = Date.now() - TEN_MINUTES
    const room = await channelWith(
      ...pierreLeftBobStays(start),
      member(ME, start + 4_000, true),
      member(ME, start + 2 * 60_000, false),
      member(BOB, start + 7 * 60_000, false)
    )

    expect(shown(room)).toEqual([
      {
        id: '$root',
        call: {
          direction: 'incoming',
          isVideo: true,
          outcome: 'answered',
          durationMs: PIERRE_LEFT - 3_000
        }
      }
    ])
  })
})

describe('the card of a call: which root is the root of which ring', () => {
  const START = (): number => Date.now() - 10 * 60_000

  it('takes the ring sent a second after the root by the same person', async () => {
    const start = START()
    const room = await channelWith(
      callRoot('$root', PIERRE, start),
      ring('$ring', PIERRE, start + 1_000)
    )

    expect(shown(room).map(({ id }) => id)).toEqual(['$root'])
  })

  it('leaves a ring of another person to itself: the root has no call', async () => {
    const start = START()
    const room = await channelWith(
      callRoot('$root', PIERRE, start),
      ring('$ring', BOB, start + 1_000)
    )

    expect(shown(room)).toEqual([
      { id: '$root', call: undefined },
      {
        id: '$ring',
        call: { direction: 'incoming', isVideo: true, outcome: 'missed' }
      }
    ])
  })

  it('leaves a ring to itself next to a plain message of its caller: only a call thread root carries a call', async () => {
    const start = START()
    const room = await channelWith(
      makeEvent('$said', PIERRE, 'Calling you now', undefined, start),
      member(PIERRE, start + 500, true),
      ring('$ring', PIERRE, start + 1_000),
      member(PIERRE, start + 5 * 60_000, false)
    )

    expect(shown(room)).toEqual([
      { id: '$said', call: undefined },
      {
        id: '$ring',
        call: { direction: 'incoming', isVideo: true, outcome: 'missed' }
      }
    ])
  })

  it('leaves the ring of a deleted root to itself, as before the call card', async () => {
    const start = START()
    const room = await channelWith(
      callRoot('$root', PIERRE, start),
      member(PIERRE, start + 500, true),
      ring('$ring', PIERRE, start + 1_000),
      member(PIERRE, start + 5 * 60_000, false),
      new MatrixEvent({
        event_id: '$redaction',
        room_id: ROOM_ID,
        sender: PIERRE,
        type: EventType.RoomRedaction,
        redacts: '$root',
        origin_server_ts: start + 6 * 60_000,
        content: { redacts: '$root' }
      })
    )

    expect(shown(room)).toEqual([
      { id: '$root', call: undefined },
      {
        id: '$ring',
        call: { direction: 'incoming', isVideo: true, outcome: 'missed' }
      }
    ])
  })

  it('takes the ring sent 30 s after the root, the last moment within 30 s', async () => {
    const start = START()
    const room = await channelWith(
      callRoot('$root', PIERRE, start),
      ring('$ring', PIERRE, start + 30_000)
    )

    expect(shown(room).map(({ id }) => id)).toEqual(['$root'])
  })

  it('leaves a ring more than 30 s after the root to itself', async () => {
    const start = START()
    const room = await channelWith(
      callRoot('$root', PIERRE, start),
      ring('$ring', PIERRE, start + 31_000)
    )

    expect(shown(room)).toEqual([
      { id: '$root', call: undefined },
      {
        id: '$ring',
        call: { direction: 'incoming', isVideo: true, outcome: 'missed' }
      }
    ])
  })
})

describe('readMainState and the card of a call', () => {
  it('counts the root as unread, and no mention, while the call goes on', async () => {
    const room = await channelWith(...pierreStarted(90_000))

    expect(readMainState(room, ME)).toMatchObject({
      unreadCount: 1,
      mentionCount: 0
    })
  })

  it('counts one unread mention, on the root, once the call is over and was missed', async () => {
    const start = Date.now() - 10 * 60_000
    const room = await channelWith(
      callRoot('$root', PIERRE, start),
      member(PIERRE, start + 500, true),
      ring('$ring', PIERRE, start + 1_000),
      member(PIERRE, start + 5 * 60_000, false)
    )

    const state = readMainState(room, ME)
    expect(state).toMatchObject({ unreadCount: 1, mentionCount: 1 })
    // Read once the receipt goes where it points, the ring hidden behind the root
    expect(readMainState(room, ME, state.latestEventId)).toMatchObject({
      unreadCount: 0,
      mentionCount: 0
    })
  })

  it('counts no mention while someone is still in a call its caller left', async () => {
    const room = await channelWith(
      ...pierreLeftBobStays(Date.now() - TEN_MINUTES)
    )

    expect(readMainState(room, ME)).toMatchObject({ mentionCount: 0 })
  })

  it('counts no mention for a call over that the reader took', async () => {
    const start = Date.now() - TEN_MINUTES
    const room = await channelWith(
      ...pierreLeftBobStays(start),
      member(ME, start + 4_000, true),
      member(ME, start + 2 * 60_000, false),
      member(BOB, start + 7 * 60_000, false)
    )

    expect(readMainState(room, ME)).toMatchObject({ mentionCount: 0 })
  })
})

describe('readActivity and the card of a call', () => {
  async function activityOf(
    ...events: MatrixEvent[]
  ): Promise<ReturnType<typeof readActivity>> {
    const client = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: ME
    })
    Object.assign(client, { clientOpts: { threadSupport: true } })
    const room = new Room(ROOM_ID, client, ME)
    await room.addLiveEvents(events, { addToState: true })
    jest.spyOn(room, 'getMyMembership').mockReturnValue(KnownMembership.Join)
    jest.spyOn(client, 'getRooms').mockReturnValue([room])
    return readActivity(client, () => new Map())
  }

  it('lists no missed call while the call goes on', async () => {
    const { missedCalls } = await activityOf(...pierreStarted(90_000))

    expect(missedCalls).toEqual([])
  })

  it('lists the missed call once over, opening the root', async () => {
    const start = Date.now() - 10 * 60_000
    const { missedCalls } = await activityOf(
      callRoot('$root', PIERRE, start),
      member(PIERRE, start + 500, true),
      ring('$ring', PIERRE, start + 1_000),
      member(PIERRE, start + 5 * 60_000, false)
    )

    expect(missedCalls).toMatchObject([
      { eventId: '$root', callerId: PIERRE, calledAt: start + 1_000 }
    ])
  })

  it('lists no missed call while someone is still in a call its caller left', async () => {
    const { missedCalls } = await activityOf(
      ...pierreLeftBobStays(Date.now() - TEN_MINUTES)
    )

    expect(missedCalls).toEqual([])
  })

  it('lists the missed call, opening the root, once the last one left too', async () => {
    const start = Date.now() - TEN_MINUTES
    const { missedCalls } = await activityOf(
      ...pierreLeftBobStays(start),
      member(BOB, start + 7 * 60_000, false)
    )

    expect(missedCalls).toMatchObject([{ eventId: '$root', callerId: PIERRE }])
  })

  it('lists no missed call for a call over that the reader took', async () => {
    const start = Date.now() - TEN_MINUTES
    const { missedCalls } = await activityOf(
      ...pierreLeftBobStays(start),
      member(ME, start + 4_000, true),
      member(ME, start + 2 * 60_000, false),
      member(BOB, start + 7 * 60_000, false)
    )

    expect(missedCalls).toEqual([])
  })
})
