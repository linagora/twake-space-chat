import { EventTimeline, EventType, MatrixEvent, type Room } from 'matrix-js-sdk'

import { readRoomName } from './readMessages'
import { makeRoom, ME, ROOM_ID } from './testing'

type Person = [id: string, membership: string, displayname?: string]

const roomOf = (people: Person[], roomName?: string): Room => {
  const room = makeRoom()
  const state = (type: string, key: string, content: object): MatrixEvent =>
    new MatrixEvent({
      type,
      state_key: key,
      sender: ME,
      event_id: `$${type}${key}`,
      room_id: ROOM_ID,
      content
    })
  room
    .getLiveTimeline()
    .getState(EventTimeline.FORWARDS)
    ?.setStateEvents([
      ...(roomName === undefined
        ? []
        : [state(EventType.RoomName, '', { name: roomName })]),
      ...people.map(([id, membership, displayname]) =>
        state(EventType.RoomMember, id, {
          membership,
          ...(displayname && { displayname })
        })
      )
    ])
  return room
}

const A = '@a:linagora.com'
const B = '@b:linagora.com'
const Q = '@qvalmori:linagora.com'

describe('readRoomName', () => {
  it('shows the display name of the member whose id is the fallback', () => {
    const room = roomOf([
      [ME, 'join', 'Me'],
      [Q, 'join', 'quentin valmori']
    ])
    expect(readRoomName(room, Q)).toBe('quentin valmori')
  })

  it('replaces the known ids of a list, invited ones too, and keeps unknown ids', () => {
    const room = roomOf([
      [ME, 'join', 'Me'],
      [A, 'join', 'Alice'],
      [B, 'invite', 'Bob']
    ])
    expect(readRoomName(room, `${A}, @unknown:x.org, ${B}`)).toBe(
      'Alice, @unknown:x.org, Bob'
    )
  })

  it('keeps the fallback of a room that has a name', () => {
    const room = roomOf(
      [
        [ME, 'join', 'Me'],
        [Q, 'join', 'quentin valmori']
      ],
      'Project'
    )
    expect(readRoomName(room, 'Project')).toBe('Project')
    expect(readRoomName(room, Q)).toBe(Q)
  })

  it('keeps a fallback without a Matrix id', () => {
    const room = roomOf([
      [ME, 'join', 'Me'],
      [A, 'join', 'Alice']
    ])
    expect(readRoomName(room, 'Alice and Bob')).toBe('Alice and Bob')
  })

  it('shows the name of the one who left when all the others left', () => {
    const room = roomOf([
      [ME, 'join', 'Me'],
      [A, 'leave', 'Alice']
    ])
    expect(readRoomName(room, A)).toBe('Alice')
  })
})
