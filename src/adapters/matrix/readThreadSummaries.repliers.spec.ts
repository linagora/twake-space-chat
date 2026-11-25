// Need (Clément, 2026-11-25, Figma « voici le design exact »): the row of a
// thread under its root message shows the avatars of the people who replied,
// most recent replier first, each person once. The summary lists them all
// (`repliers`); the screen keeps three. An edit, a reaction or a deleted
// reply is nobody's reply, as for the last reply.
import { EventTimeline, EventType, MatrixEvent, type Room } from 'matrix-js-sdk'

import { readThreadSummaries } from './readThreadSummaries'
import { makeEvent, makeRoom, ME, ROOM_ID } from './testing'

const ANA = '@ana:twake.app'
const BEN = '@ben:twake.app'
const CID = '@cid:twake.app'
const ANA_PICTURE = 'mxc://twake.app/ana'

/** Members of the room, with their display name and picture. */
function withMembers(
  room: Room,
  members: readonly { userId: string; name: string; avatarUrl?: string }[]
): Room {
  room
    .getLiveTimeline()
    .getState(EventTimeline.FORWARDS)
    ?.setStateEvents(
      members.map(
        ({ userId, name, avatarUrl }) =>
          new MatrixEvent({
            type: EventType.RoomMember,
            state_key: userId,
            sender: userId,
            event_id: `$join-${userId}`,
            room_id: ROOM_ID,
            content: {
              membership: 'join',
              displayname: name,
              ...(avatarUrl && { avatar_url: avatarUrl })
            }
          })
      )
    )
  return room
}

const aRoomOfThree = (): Room =>
  withMembers(makeRoom(), [
    { userId: ANA, name: 'Ana Lopez', avatarUrl: ANA_PICTURE },
    { userId: BEN, name: 'Ben Okafor' },
    { userId: CID, name: 'Cid Moreau' }
  ])

const replierIdsOf = (room: Room): string[] | undefined =>
  readThreadSummaries(room, ME)[0]?.repliers.map(({ userId }) => userId)

describe('readThreadSummaries, the people who replied in a thread', () => {
  it('lists each person who replied once, the most recent replier first', () => {
    const room = aRoomOfThree()
    const thread = room.createThread(
      '$root',
      makeEvent('$root', CID, 'question'),
      [],
      false
    )
    thread.addEvents(
      [
        makeEvent('$r1', ANA, 'one', '$root', 10),
        makeEvent('$r2', BEN, 'two', '$root', 20),
        makeEvent('$r3', ANA, 'three', '$root', 30)
      ],
      false
    )

    expect(replierIdsOf(room)).toEqual([ANA, BEN])
  })

  it('gives each one their display name and picture, no picture when they have none', () => {
    const room = aRoomOfThree()
    const thread = room.createThread(
      '$root',
      makeEvent('$root', CID, 'question'),
      [],
      false
    )
    thread.addEvents(
      [
        makeEvent('$r1', BEN, 'one', '$root', 10),
        makeEvent('$r2', ANA, 'two', '$root', 20)
      ],
      false
    )

    expect(readThreadSummaries(room, ME)[0]?.repliers).toEqual([
      { userId: ANA, name: 'Ana Lopez', avatarUrl: ANA_PICTURE },
      { userId: BEN, name: 'Ben Okafor', avatarUrl: null }
    ])
  })

  it('leaves out the author of the root who did not reply', () => {
    const room = aRoomOfThree()
    const thread = room.createThread(
      '$root',
      makeEvent('$root', CID, 'question'),
      [],
      false
    )
    thread.addEvents([makeEvent('$r1', ANA, 'answer', '$root', 10)], false)

    expect(replierIdsOf(room)).toEqual([ANA])
  })

  it('lists the author of the root who also replied', () => {
    const room = aRoomOfThree()
    const thread = room.createThread(
      '$root',
      makeEvent('$root', CID, 'question'),
      [],
      false
    )
    thread.addEvents(
      [
        makeEvent('$r1', ANA, 'answer', '$root', 10),
        makeEvent('$r2', CID, 'thanks', '$root', 20)
      ],
      false
    )

    expect(replierIdsOf(room)).toEqual([CID, ANA])
  })

  it('counts nobody for an edit, a reaction or a deleted reply', () => {
    const room = aRoomOfThree()
    const thread = room.createThread(
      '$root',
      makeEvent('$root', CID, 'question'),
      [],
      false
    )
    thread.addEvents(
      [
        makeEvent('$r1', ANA, 'helo', '$root', 10),
        // An edit is no reply, whoever sends it
        new MatrixEvent({
          event_id: '$edit',
          room_id: ROOM_ID,
          sender: BEN,
          type: EventType.RoomMessage,
          origin_server_ts: 20,
          content: {
            msgtype: 'm.text',
            body: '* hello',
            'm.new_content': { msgtype: 'm.text', body: 'hello' },
            'm.relates_to': { rel_type: 'm.replace', event_id: '$r1' }
          }
        }),
        new MatrixEvent({
          event_id: '$reaction',
          room_id: ROOM_ID,
          sender: CID,
          type: EventType.Reaction,
          origin_server_ts: 30,
          content: {
            'm.relates_to': {
              rel_type: 'm.annotation',
              event_id: '$r1',
              key: '👍'
            }
          }
        }),
        new MatrixEvent({
          event_id: '$deleted',
          room_id: ROOM_ID,
          sender: ME,
          type: EventType.RoomMessage,
          origin_server_ts: 40,
          content: {},
          unsigned: {
            redacted_because: {
              event_id: '$redaction',
              type: EventType.RoomRedaction,
              sender: ME,
              origin_server_ts: 41,
              content: {},
              unsigned: {}
            }
          }
        })
      ],
      false
    )

    expect(replierIdsOf(room)).toEqual([ANA])
  })

  it('lists the user too when they replied', () => {
    const room = aRoomOfThree()
    const thread = room.createThread(
      '$root',
      makeEvent('$root', CID, 'question'),
      [],
      false
    )
    thread.addEvents(
      [
        makeEvent('$r1', ANA, 'one', '$root', 10),
        makeEvent('$r2', ME, 'mine', '$root', 20)
      ],
      false
    )

    expect(replierIdsOf(room)).toEqual([ME, ANA])
  })

  it('keeps every person who replied, past the three the screen shows', () => {
    const room = aRoomOfThree()
    const thread = room.createThread(
      '$root',
      makeEvent('$root', ME, 'question'),
      [],
      false
    )
    thread.addEvents(
      [
        makeEvent('$r1', ANA, 'one', '$root', 10),
        makeEvent('$r2', BEN, 'two', '$root', 20),
        makeEvent('$r3', CID, 'three', '$root', 30),
        makeEvent('$r4', ME, 'four', '$root', 40)
      ],
      false
    )

    expect(replierIdsOf(room)).toEqual([ME, CID, BEN, ANA])
  })
})
