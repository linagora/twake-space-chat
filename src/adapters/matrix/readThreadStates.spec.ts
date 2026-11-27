import {
  createClient,
  EventType,
  MatrixEvent,
  ReceiptType,
  Room
} from 'matrix-js-sdk'

import { readThreadStates } from './readThreadStates'

const ME = '@me:twake.app'
const ALICE = '@alice:twake.app'
const ROOM_ID = '!room:twake.app'

const makeEvent = (
  eventId: string,
  sender: string,
  threadRootId?: string
): MatrixEvent =>
  new MatrixEvent({
    event_id: eventId,
    room_id: ROOM_ID,
    sender,
    type: EventType.RoomMessage,
    origin_server_ts: 1,
    content: {
      msgtype: 'm.text',
      body: 'hello',
      ...(threadRootId && {
        'm.relates_to': { rel_type: 'm.thread', event_id: threadRootId }
      })
    }
  })

const makeReceipt = (eventId: string, threadId: string): MatrixEvent =>
  new MatrixEvent({
    type: EventType.Receipt,
    room_id: ROOM_ID,
    content: {
      [eventId]: {
        [ReceiptType.Read]: { [ME]: { ts: 2, thread_id: threadId } }
      }
    }
  })

const setup = (rootSender = ME): Room => {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  // What startClient({ threadSupport: true }) sets, without a network
  Object.assign(client, { clientOpts: { threadSupport: true } })
  const room = new Room(ROOM_ID, client, ME)
  const root = makeEvent('$root', rootSender)
  room.createThread('$root', root, [], false)
  return room
}

const addReplies = (room: Room, senders: string[]): void => {
  const thread = room.getThread('$root')
  thread?.addEvents(
    senders.map((sender, index) =>
      makeEvent(`$r${String(index)}`, sender, '$root')
    ),
    false
  )
}

/**
 * Alice's `$root` in the timeline, her one reply in its thread, then a plain
 * reply to `$root` (`m.in_reply_to`, no m.thread) by `sender`, synced later:
 * a message of the main timeline (spec), never a reply of the thread.
 */
const withPlainReplyToRoot = async (sender: string): Promise<Room> => {
  const room = setup(ALICE)
  const root = room.getThread('$root')?.rootEvent
  if (root) await room.addLiveEvents([root], { addToState: false })
  addReplies(room, [ALICE])
  await room.addLiveEvents(
    [
      new MatrixEvent({
        event_id: '$plain',
        room_id: ROOM_ID,
        sender,
        type: EventType.RoomMessage,
        origin_server_ts: 3,
        content: {
          msgtype: 'm.text',
          body: 'about the root',
          'm.relates_to': { 'm.in_reply_to': { event_id: '$root' } }
        }
      })
    ],
    { addToState: false }
  )
  return room
}

describe('readThreadStates', () => {
  it('does not count a plain reply to the root as an unread reply of its thread', async () => {
    const room = await withPlainReplyToRoot(ALICE)

    expect(readThreadStates(room, ME)[0]).toMatchObject({
      threadId: '$root',
      unreadCount: 1,
      latestEventId: '$r0'
    })
  })

  it('keeps the thread unread when the user answers its root in the conversation', async () => {
    const room = await withPlainReplyToRoot(ME)

    expect(readThreadStates(room, ME)[0]?.unreadCount).toBe(1)
  })

  it('counts the replies of others when the user never read the thread', () => {
    const room = setup()
    addReplies(room, [ALICE, ALICE])

    const [thread] = readThreadStates(room, ME)

    expect(thread).toMatchObject({
      threadId: '$root',
      unreadCount: 2,
      latestEventId: '$r1'
    })
  })

  it('counts nothing of an ignored person', () => {
    const room = setup()
    addReplies(room, [ALICE, '@bob:twake.app'])

    const [thread] = readThreadStates(
      room,
      ME,
      new Map(),
      new Map(),
      id => id === ALICE
    )

    expect(thread?.unreadCount).toBe(1)
  })

  it('counts only the replies after the threaded read receipt', () => {
    const room = setup()
    addReplies(room, [ALICE, ALICE, ALICE])
    room.addReceipt(makeReceipt('$r0', '$root'))

    const [thread] = readThreadStates(room, ME)

    expect(thread?.unreadCount).toBe(2)
  })

  it('leaves the thread read once the receipt reaches its last reply', () => {
    const room = setup()
    addReplies(room, [ALICE, ALICE])
    room.addReceipt(makeReceipt('$r1', '$root'))

    const [thread] = readThreadStates(room, ME)

    expect(thread?.unreadCount).toBe(0)
  })

  it('reads up to the receipt that came while the SDK reloaded the thread', () => {
    // After a reload the SDK fetches each thread again: it empties the
    // timeline of the thread, and the receipt the sliding sync brings in
    // the meantime cannot be ordered against the receipt it made up on the
    // reply of the user. It keeps that one, which is older (#710)
    const room = setup(ALICE)
    addReplies(room, [ME, ALICE, ALICE])
    const thread = room.getThread('$root')
    const replies = thread?.events.filter(event => event.getId() !== '$root')
    thread?.timelineSet.resetLiveTimeline()
    room.addReceipt(makeReceipt('$r2', '$root'))
    thread?.timelineSet.addEventsToTimeline(
      [...(replies ?? [])].reverse(),
      true,
      false,
      thread.liveTimeline
    )

    // The receipt the SDK made up on the reply of the user shadows the one
    // of the server
    expect(thread?.getReadReceiptForUserId(ME)?.eventId).toBe('$r0')
    expect(readThreadStates(room, ME)[0]?.unreadCount).toBe(0)
  })

  it('still reads up to the reply of the user while the receipt points to an event not held', () => {
    const room = setup(ALICE)
    addReplies(room, [ME, ALICE])
    room.addReceipt(makeReceipt('$elsewhere', '$root'))

    expect(readThreadStates(room, ME)[0]?.unreadCount).toBe(1)
  })

  it('reads what came before a reply of the user', () => {
    const room = setup()
    addReplies(room, [ALICE, ME, ALICE])

    const [thread] = readThreadStates(room, ME)

    expect(thread?.unreadCount).toBe(1)
  })

  it('counts a reply that names the user as a mention', () => {
    const room = setup()
    room.getThread('$root')?.addEvents(
      [
        new MatrixEvent({
          event_id: '$named',
          room_id: ROOM_ID,
          sender: ALICE,
          type: EventType.RoomMessage,
          origin_server_ts: 1,
          content: {
            msgtype: 'm.text',
            body: 'me, look',
            'm.mentions': { user_ids: [ME] },
            'm.relates_to': { rel_type: 'm.thread', event_id: '$root' }
          }
        })
      ],
      false
    )

    expect(readThreadStates(room, ME)[0]).toMatchObject({
      unreadCount: 1,
      mentionCount: 1
    })
  })

  it('does not count the replies of the user', () => {
    const room = setup()
    addReplies(room, [ME, ME])

    const [thread] = readThreadStates(room, ME)

    expect(thread?.unreadCount).toBe(0)
  })

  it('follows the thread the user replied to or started', () => {
    const replied = setup(ALICE)
    addReplies(replied, [ME])
    const started = setup(ME)
    addReplies(started, [ALICE])
    const other = setup(ALICE)
    addReplies(other, [ALICE])

    expect(readThreadStates(replied, ME)[0]?.isParticipating).toBe(true)
    expect(readThreadStates(started, ME)[0]?.isParticipating).toBe(true)
    expect(readThreadStates(other, ME)[0]?.isParticipating).toBe(false)
  })

  it('follows a new thread the user replied to, once the SDK forgot it', () => {
    const room = setup(ALICE)
    addReplies(room, [ME])
    // What the SDK does when it has loaded the start of a new thread
    Object.assign(room.getThread('$root') ?? {}, {
      _currentUserParticipated: false
    })

    expect(readThreadStates(room, ME)[0]?.isParticipating).toBe(true)
  })

  it('lets a choice beat taking part, and a muted thread counts nothing', () => {
    const other = setup(ALICE)
    addReplies(other, [ALICE])
    const mine = setup(ALICE)
    addReplies(mine, [ME, ALICE])

    const follow = new Map([['$root', 'follow' as const]])
    expect(readThreadStates(other, ME, undefined, follow)[0]).toMatchObject({
      isParticipating: true,
      unreadCount: 1
    })
    const unfollow = new Map([['$root', 'unfollow' as const]])
    expect(
      readThreadStates(mine, ME, undefined, unfollow)[0]?.isParticipating
    ).toBe(false)
    const mute = new Map([['$root', 'mute' as const]])
    expect(readThreadStates(mine, ME, undefined, mute)[0]).toMatchObject({
      isParticipating: true,
      isMuted: true,
      unreadCount: 0,
      mentionCount: 0
    })
  })
})

describe('readThreadStates and the unread mentions to jump to', () => {
  const naming = (eventId: string, ts: number): MatrixEvent =>
    new MatrixEvent({
      event_id: eventId,
      room_id: ROOM_ID,
      sender: ALICE,
      type: EventType.RoomMessage,
      origin_server_ts: ts,
      content: {
        msgtype: 'm.text',
        body: 'me, look',
        'm.mentions': { user_ids: [ME] },
        'm.relates_to': { rel_type: 'm.thread', event_id: '$root' }
      }
    })
  const withMentions = (): Room => {
    const room = setup(ALICE)
    room
      .getThread('$root')
      ?.addEvents([naming('$n1', 10), naming('$n2', 20)], false)
    return room
  }

  it('lists each unread mention of a thread with its time, followed or not', () => {
    const [thread] = readThreadStates(withMentions(), ME)

    expect(thread?.isParticipating).toBe(false)
    expect(thread?.mentions).toEqual([
      { eventId: '$n1', at: 10 },
      { eventId: '$n2', at: 20 }
    ])
  })

  it('no longer lists a mention read in the thread', () => {
    const room = withMentions()
    room.addReceipt(makeReceipt('$n1', '$root'))

    expect(readThreadStates(room, ME)[0]?.mentions).toEqual([
      { eventId: '$n2', at: 20 }
    ])
  })

  it('lists none of a muted thread (D60)', () => {
    const muted = new Map([['$root', 'mute' as const]])
    const [listed] = readThreadStates(withMentions(), ME)
    const [silent] = readThreadStates(withMentions(), ME, new Map(), muted)

    expect(listed?.mentions).toHaveLength(2)
    expect(silent?.mentions ?? []).toEqual([])
  })

  it('lists none of an ignored person', () => {
    const [listed] = readThreadStates(withMentions(), ME)
    const [ignored] = readThreadStates(
      withMentions(),
      ME,
      new Map(),
      new Map(),
      id => id === ALICE
    )

    expect(listed?.mentions).toHaveLength(2)
    expect(ignored?.mentions ?? []).toEqual([])
  })
})
