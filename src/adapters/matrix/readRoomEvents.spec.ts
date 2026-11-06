import { EventType, MatrixEvent } from 'matrix-js-sdk'

import { liveState } from './liveState'
import { readRoomEvents } from './readRoomEvents'
import { makeRoom, makeSpaceRoom, ROOM_ID } from './testing'

function member(
  sender: string,
  target: string,
  before: string,
  after: string
): MatrixEvent {
  return new MatrixEvent({
    event_id: `$${sender}${target}${after}`,
    room_id: ROOM_ID,
    sender,
    state_key: target,
    type: EventType.RoomMember,
    origin_server_ts: 1,
    content: { membership: after },
    unsigned: { prev_content: { membership: before } }
  })
}

function kindsOf(event: MatrixEvent): string[] {
  const room = makeRoom()
  jest
    .spyOn(room, 'getLiveTimeline')
    .mockReturnValue({
      getEvents: () => [event],
      getNeighbouringTimeline: () => null
    } as never)
  return readRoomEvents(room).map(line => line.kind)
}

describe('readRoomEvents invitations', () => {
  it('reads an invitation withdrawn by someone else as a removal', () => {
    expect(kindsOf(member('@a:x', '@p:x', 'invite', 'leave'))).toEqual([
      'removed'
    ])
  })

  it('reads a refused invitation as no event', () => {
    expect(kindsOf(member('@p:x', '@p:x', 'invite', 'leave'))).toEqual([])
  })

  it('reads a lifted ban as no event', () => {
    expect(kindsOf(member('@a:x', '@p:x', 'ban', 'leave'))).toEqual([])
  })
})

describe('readRoomEvents members', () => {
  it('reads each change of a member', () => {
    expect(kindsOf(member('@a:x', '@p:x', 'leave', 'invite'))).toEqual([
      'invited'
    ])
    expect(kindsOf(member('@p:x', '@p:x', 'invite', 'join'))).toEqual([
      'joined'
    ])
    expect(kindsOf(member('@p:x', '@p:x', 'join', 'leave'))).toEqual(['left'])
    expect(kindsOf(member('@a:x', '@p:x', 'join', 'leave'))).toEqual([
      'removed'
    ])
  })

  it('reads a new picture or a ban as no event', () => {
    expect(kindsOf(member('@p:x', '@p:x', 'join', 'join'))).toEqual([])
    expect(kindsOf(member('@a:x', '@p:x', 'join', 'ban'))).toEqual([])
  })
})

describe('readRoomEvents of the room itself', () => {
  const state = (
    type: string,
    content: object,
    prevContent: object = {}
  ): MatrixEvent =>
    new MatrixEvent({
      event_id: `$${type}`,
      room_id: ROOM_ID,
      sender: '@a:x',
      state_key: '',
      type,
      content,
      unsigned: { prev_content: prevContent }
    })

  it('reads the creation', () => {
    expect(kindsOf(state(EventType.RoomCreate, {}))).toEqual(['created'])
  })

  it('reads a renaming, not the first name nor an emptied one', () => {
    const named = { name: 'old' }
    expect(kindsOf(state(EventType.RoomName, { name: 'new' }, named))).toEqual([
      'renamed'
    ])
    expect(kindsOf(state(EventType.RoomName, { name: 'new' }))).toEqual([])
    expect(kindsOf(state(EventType.RoomName, { name: '' }, named))).toEqual([])
  })

  it('reads a message and a redacted event as no event', () => {
    const message = new MatrixEvent({
      event_id: '$m',
      room_id: ROOM_ID,
      sender: '@a:x',
      type: EventType.RoomMessage,
      content: {}
    })
    const redacted = state(EventType.RoomCreate, {})
    jest.spyOn(redacted, 'isRedacted').mockReturnValue(true)

    expect(kindsOf(message)).toEqual([])
    expect(kindsOf(redacted)).toEqual([])
  })
})

describe('readRoomEvents in a room of the bridge of Twake Space', () => {
  const read = (...events: MatrixEvent[]): string[] => {
    const room = makeSpaceRoom('@matrixadmin:x')
    const state = liveState(room)
    jest.spyOn(room, 'getLiveTimeline').mockReturnValue({
      getEvents: () => events,
      getState: () => state,
      getNeighbouringTimeline: () => null
    } as never)
    return readRoomEvents(room).map(line => line.kind)
  }

  it('draws no line for what the bridge did or what was done to it', () => {
    expect(
      read(
        member('@matrixadmin:x', '@matrixadmin:x', 'invite', 'join'),
        member('@matrixadmin:x', '@p:x', 'leave', 'invite')
      )
    ).toEqual([])
  })

  it('still draws the lines of the people', () => {
    expect(read(member('@p:x', '@p:x', 'invite', 'join'))).toEqual(['joined'])
  })
})
