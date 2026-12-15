import {
  EventStatus,
  EventTimeline,
  EventType,
  MatrixEvent
} from 'matrix-js-sdk'

import { readThreadSummaries } from './readThreadSummaries'
import { makeEvent, makeRoom, ME, ROOM_ID } from './testing'
import { THREAD_RESOLVED } from './threadResolved'

const CLEMENT = '@clement:twake.app'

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

  it('counts the replies held when the count of the root is stale, and reads what came before an own reply', () => {
    const room = makeRoom()
    const thread = room.createThread(
      '$root',
      makeEvent('$root', CLEMENT, 'question'),
      [],
      false
    )
    thread.addEvents(
      [
        makeEvent('$r1', CLEMENT, 'one', '$root', 10),
        makeEvent('$r2', ME, 'mine', '$root', 20)
      ],
      false
    )
    // Sliding sync does not send the root again: its count stays at 1
    jest.spyOn(thread, 'length', 'get').mockReturnValue(1)

    expect(readThreadSummaries(room, ME)[0]).toMatchObject({
      replyCount: 2,
      unread: { unreadCount: 0, mentionCount: 0 }
    })
  })

  it('dates the last reply of the user that went out', () => {
    const room = makeRoom()
    const thread = room.createThread(
      '$root',
      makeEvent('$root', CLEMENT, 'question'),
      [],
      false
    )
    const unsent = makeEvent('$r3', ME, 'lost', '$root', 30)
    unsent.setStatus(EventStatus.NOT_SENT)
    thread.addEvents(
      [
        makeEvent('$r1', ME, 'first reply', '$root', 10),
        makeEvent('$r2', CLEMENT, 'second reply', '$root', 20),
        unsent
      ],
      false
    )

    expect(readThreadSummaries(room, ME)[0]?.lastOwnReplyAt).toBe(10)
  })

  it('dates no reply of the user in a thread they only started', () => {
    const room = makeRoom()
    const thread = room.createThread(
      '$root',
      makeEvent('$root', ME, 'question', undefined, 5),
      [],
      false
    )
    thread.addEvents([makeEvent('$r1', CLEMENT, 'answer', '$root', 10)], false)

    expect(readThreadSummaries(room, ME)[0]?.lastOwnReplyAt).toBeUndefined()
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

// Emil skills audit (break-ui, report E #14), asked by Clément, 2026-11-09:
// the last author of a thread with U+202E in their name would turn around
// the text after it on the thread card (D632).
describe('readThreadSummaries, a name that would turn the text around it', () => {
  it('shows the last author without the reversing character', () => {
    const room = makeRoom()
    room
      .getLiveTimeline()
      .getState(EventTimeline.FORWARDS)
      ?.setStateEvents([
        new MatrixEvent({
          type: EventType.RoomMember,
          state_key: CLEMENT,
          sender: CLEMENT,
          event_id: '$join',
          room_id: ROOM_ID,
          content: { membership: 'join', displayname: 'Alice‮txt.exe' }
        })
      ])
    const thread = room.createThread(
      '$root',
      makeEvent('$root', ME, 'question'),
      [],
      false
    )
    thread.addEvents([makeEvent('$r1', CLEMENT, 'answer', '$root', 10)], false)

    // The name read in order; the SDK may add the Matrix id after it
    const name = readThreadSummaries(room, ME)[0]?.lastReply?.senderName
    expect(name).toContain('Alicetxt.exe')
    expect(name).not.toContain('\u202E')
  })

  describe('the picture of the author of the last reply', () => {
    const lastReplyOf = (avatar?: string): unknown => {
      const room = makeRoom()
      room
        .getLiveTimeline()
        .getState(EventTimeline.FORWARDS)
        ?.setStateEvents([
          new MatrixEvent({
            type: EventType.RoomMember,
            state_key: CLEMENT,
            sender: CLEMENT,
            event_id: '$join',
            room_id: ROOM_ID,
            content: {
              membership: 'join',
              ...(avatar && { avatar_url: avatar })
            }
          })
        ])
      const thread = room.createThread(
        '$root',
        makeEvent('$root', ME, 'question'),
        [],
        false
      )
      thread.addEvents(
        [makeEvent('$r1', CLEMENT, 'answer', '$root', 10)],
        false
      )
      return readThreadSummaries(room, ME)[0]?.lastReply
    }

    it('gives the picture of its author', () => {
      expect(lastReplyOf('mxc://twake.app/clement')).toMatchObject({
        senderAvatarUrl: 'mxc://twake.app/clement'
      })
    })

    it('gives none when its author has no picture', () => {
      const reply = lastReplyOf() as { senderAvatarUrl?: string | null }
      expect(reply.senderAvatarUrl ?? null).toBeNull()
    })
  })
})
