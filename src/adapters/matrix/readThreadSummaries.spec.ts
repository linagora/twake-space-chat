import {
  createClient,
  EventTimeline,
  EventType,
  MatrixEvent,
  Room
} from 'matrix-js-sdk'

import { readThreadSummaries } from './readThreadSummaries'
import { THREAD_RESOLVED } from './threadResolved'

const ME = '@me:twake.app'
const CLEMENT = '@clement:twake.app'
const ROOM_ID = '!room:twake.app'

const makeEvent = (
  eventId: string,
  sender: string,
  body: string,
  threadRootId?: string,
  ts = 1
): MatrixEvent =>
  new MatrixEvent({
    event_id: eventId,
    room_id: ROOM_ID,
    sender,
    type: EventType.RoomMessage,
    origin_server_ts: ts,
    content: {
      msgtype: 'm.text',
      body,
      ...(threadRootId && {
        'm.relates_to': { rel_type: 'm.thread', event_id: threadRootId }
      })
    }
  })

const makeRoom = (): Room => {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  // What startClient({ threadSupport: true }) sets, without a network
  Object.assign(client, { clientOpts: { threadSupport: true } })
  return new Room(ROOM_ID, client, ME)
}

describe('readThreadSummaries', () => {
  it('leaves out a thread opened on a message with no reply sent yet', () => {
    const room = makeRoom()
    room.createThread('$root', makeEvent('$root', CLEMENT, 'test'), [], false)

    expect(readThreadSummaries(room, ME)).toEqual([])
  })

  it('shows the root, the reply count and the last reply of a thread', () => {
    const room = makeRoom()
    const thread = room.createThread(
      '$root',
      makeEvent('$root', CLEMENT, 'azdazdzad\nsecond line'),
      [],
      false
    )
    thread.addEvents(
      [
        makeEvent('$r1', ME, 'first reply', '$root', 10),
        makeEvent('$r2', CLEMENT, 'zadazdzadaz', '$root', 20)
      ],
      false
    )

    const [summary] = readThreadSummaries(room, ME)

    expect(summary).toMatchObject({
      threadId: '$root',
      title: 'azdazdzad',
      replyCount: 2,
      lastReply: {
        senderId: CLEMENT,
        text: 'zadazdzadaz',
        sentAt: 20
      },
      unread: { unreadCount: 1, mentionCount: 0 },
      isParticipating: true
    })
  })

  it('shows an edited reply with its new text, without counting the edit as unread', () => {
    const room = makeRoom()
    const thread = room.createThread(
      '$root',
      makeEvent('$root', ME, 'question'),
      [],
      false
    )
    thread.addEvents(
      [
        makeEvent('$r1', CLEMENT, 'helo', '$root', 10),
        new MatrixEvent({
          event_id: '$edit',
          room_id: ROOM_ID,
          sender: CLEMENT,
          type: EventType.RoomMessage,
          origin_server_ts: 11,
          content: {
            msgtype: 'm.text',
            body: '* hello',
            'm.new_content': { msgtype: 'm.text', body: 'hello' },
            'm.relates_to': { rel_type: 'm.replace', event_id: '$r1' }
          }
        })
      ],
      false
    )

    const [summary] = readThreadSummaries(room, ME)

    expect(summary?.lastReply?.text).not.toBe('* hello')
    expect(summary?.unread.unreadCount).toBe(1)
  })

  it('marks a thread resolved while its state event says so', () => {
    const room = makeRoom()
    const thread = room.createThread(
      '$root',
      makeEvent('$root', CLEMENT, 'question'),
      [],
      false
    )
    thread.addEvents([makeEvent('$r1', ME, 'answer', '$root', 10)], false)
    const resolve = (resolved: boolean): MatrixEvent =>
      new MatrixEvent({
        event_id: `$state${String(resolved)}`,
        room_id: ROOM_ID,
        sender: ME,
        type: THREAD_RESOLVED,
        state_key: '$root',
        origin_server_ts: 30,
        content: { resolved }
      })

    expect(readThreadSummaries(room, ME)[0]?.isResolved).toBe(false)
    room
      .getLiveTimeline()
      .getState(EventTimeline.FORWARDS)
      ?.setStateEvents([resolve(true)])
    expect(readThreadSummaries(room, ME)[0]?.isResolved).toBe(true)
    room
      .getLiveTimeline()
      .getState(EventTimeline.FORWARDS)
      ?.setStateEvents([resolve(false)])
    expect(readThreadSummaries(room, ME)[0]?.isResolved).toBe(false)
  })

  it('lists nothing for a room without thread', () => {
    expect(readThreadSummaries(makeRoom(), ME)).toEqual([])
  })
})
