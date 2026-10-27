import { EventType, MatrixEvent } from 'matrix-js-sdk'

import { readRoomEvents } from './readRoomEvents'
import { makeRoom, ROOM_ID } from './testing'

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
    .mockReturnValue({ getEvents: () => [event] } as never)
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
