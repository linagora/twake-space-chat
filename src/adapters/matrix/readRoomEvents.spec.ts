import {
  createClient,
  EventTimeline,
  EventType,
  MatrixEvent,
  Room
} from 'matrix-js-sdk'

import { liveState } from './liveState'
import { readRoomEvents } from './readRoomEvents'
import { makeRoom, makeSpaceRoom, ME, ROOM_ID } from './testing'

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
  jest.spyOn(room, 'getLiveTimeline').mockReturnValue({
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

// #1105: the channels of a space of Twake Space carry no #twake-space- alias,
// yet the bridge created them and invited people in them (D569).
describe('readRoomEvents in a channel of a space of Twake Space', () => {
  const SPACE_ID = '!space:twake.app'
  const BRIDGE = '@matrixadmin:x'

  const stateOf = (
    roomId: string,
    sender: string,
    type: string,
    stateKey: string,
    content: object
  ): MatrixEvent =>
    new MatrixEvent({
      type,
      state_key: stateKey,
      sender,
      event_id: `$${roomId}${type}${stateKey}`,
      room_id: roomId,
      content
    })

  /** A channel, child of a space the client knows; no alias: a space the bridge does not hold. */
  function channel(opts: {
    spaceAlias?: string
    channelCreator: string
    link?: 'parent' | 'child'
    /** Who created the space; the bridge by default. */
    spaceCreator?: string
    /** Whether the creator of the space is still in it; yes by default. */
    creatorHoldsSpace?: boolean
  }): Room {
    const spaceCreator = opts.spaceCreator ?? BRIDGE
    const client = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: ME
    })
    Object.assign(client, { clientOpts: { threadSupport: true } })
    const space = new Room(SPACE_ID, client, ME)
    const room = new Room(ROOM_ID, client, ME)
    const put = (target: Room, events: MatrixEvent[]): void =>
      target
        .getLiveTimeline()
        .getState(EventTimeline.FORWARDS)
        ?.setStateEvents(events)
    const viaChild = opts.link === 'child'
    put(space, [
      stateOf(SPACE_ID, spaceCreator, EventType.RoomCreate, '', {
        type: 'm.space'
      }),
      stateOf(SPACE_ID, spaceCreator, EventType.RoomMember, spaceCreator, {
        membership: opts.creatorHoldsSpace === false ? 'leave' : 'join'
      }),
      ...(opts.spaceAlias
        ? [
            stateOf(SPACE_ID, spaceCreator, EventType.RoomCanonicalAlias, '', {
              alias: opts.spaceAlias
            })
          ]
        : []),
      ...(viaChild
        ? [
            stateOf(SPACE_ID, spaceCreator, EventType.SpaceChild, ROOM_ID, {
              via: ['twake.app']
            })
          ]
        : [])
    ])
    put(room, [
      stateOf(ROOM_ID, opts.channelCreator, EventType.RoomCreate, '', {}),
      ...(viaChild
        ? []
        : [
            stateOf(ROOM_ID, BRIDGE, EventType.SpaceParent, SPACE_ID, {
              via: ['twake.app']
            })
          ])
    ])
    jest
      .spyOn(client, 'getRoom')
      .mockImplementation(id =>
        id === SPACE_ID ? space : id === ROOM_ID ? room : null
      )
    space.updateMyMembership('join')
    jest.spyOn(client, 'getRooms').mockReturnValue([space, room])
    return room
  }

  const read = (room: Room, ...events: MatrixEvent[]): string[] => {
    const state = liveState(room)
    jest.spyOn(room, 'getLiveTimeline').mockReturnValue({
      getEvents: () => events,
      getState: () => state,
      getNeighbouringTimeline: () => null
    } as never)
    return readRoomEvents(room).map(line => line.kind)
  }

  const created = (sender: string): MatrixEvent =>
    stateOf(ROOM_ID, sender, EventType.RoomCreate, '', {})
  const ALIAS = '#twake-space-0f3a:twake.app'

  it('draws no line of the bridge in a channel the bridge created', () => {
    const room = channel({ spaceAlias: ALIAS, channelCreator: BRIDGE })
    expect(
      read(
        room,
        created(BRIDGE),
        member(BRIDGE, BRIDGE, 'invite', 'join'),
        member(BRIDGE, '@p:x', 'leave', 'invite')
      )
    ).toEqual([])
  })

  it('does the same when only the space lists the channel as its child', () => {
    const room = channel({
      spaceAlias: ALIAS,
      channelCreator: BRIDGE,
      link: 'child'
    })
    expect(
      read(room, created(BRIDGE), member(BRIDGE, '@p:x', 'leave', 'invite'))
    ).toEqual([])
  })

  it('hides the invitations of the bridge in a channel a person created, and keeps the creation', () => {
    const room = channel({ spaceAlias: ALIAS, channelCreator: '@p:x' })
    expect(
      read(
        room,
        created('@p:x'),
        member(BRIDGE, '@q:x', 'leave', 'invite'),
        member('@p:x', '@q:x', 'invite', 'join')
      )
    ).toEqual(['created', 'joined'])
  })

  it('still draws what the people did in such a channel', () => {
    const room = channel({ spaceAlias: ALIAS, channelCreator: BRIDGE })
    expect(
      read(
        room,
        created(BRIDGE),
        member('@p:x', '@q:x', 'leave', 'invite'),
        member('@q:x', '@q:x', 'invite', 'join')
      )
    ).toEqual(['invited', 'joined'])
  })

  it('changes nothing in a channel of a space the bridge does not hold', () => {
    const room = channel({ channelCreator: BRIDGE })
    expect(
      read(
        room,
        created(BRIDGE),
        member(BRIDGE, BRIDGE, 'invite', 'join'),
        member(BRIDGE, '@p:x', 'leave', 'invite')
      )
    ).toEqual(['created', 'joined', 'invited'])
  })

  const bridgeLines = (room: Room): string[] =>
    read(
      room,
      created(BRIDGE),
      member(BRIDGE, BRIDGE, 'invite', 'join'),
      member(BRIDGE, '@p:x', 'leave', 'invite')
    )

  it('does not take a space of another homeserver aliased #twake-space- for the bridge', () => {
    const room = channel({
      spaceAlias: '#twake-space-x:other.org',
      channelCreator: BRIDGE
    })
    expect(bridgeLines(room)).toEqual(['created', 'joined', 'invited'])
  })

  it('does not take a person who made a space aliased #twake-space- on another homeserver for the bridge', () => {
    const room = channel({
      spaceAlias: '#twake-space-x:other.org',
      spaceCreator: '@mallory:other.org',
      channelCreator: '@p:x',
      link: 'child'
    })
    expect(
      read(
        room,
        created('@p:x'),
        member('@mallory:other.org', '@q:x', 'leave', 'invite')
      )
    ).toEqual(['created', 'invited'])
  })

  it('does not take the creator of the space for the bridge once it no longer holds the space', () => {
    const room = channel({
      spaceAlias: ALIAS,
      channelCreator: BRIDGE,
      creatorHoldsSpace: false
    })
    expect(bridgeLines(room)).toEqual(['created', 'joined', 'invited'])
  })

  it('looks the bridge up once for the whole timeline, not once per event', () => {
    const room = channel({ spaceAlias: ALIAS, channelCreator: BRIDGE })
    const getRooms = jest.spyOn(room.client, 'getRooms')
    const getRoom = jest.spyOn(room.client, 'getRoom')
    const crowd = Array.from({ length: 50 }, (_, i) =>
      member('@p:x', `@u${String(i)}:x`, 'leave', 'invite')
    )
    expect(read(room, created(BRIDGE), ...crowd)).toHaveLength(50)
    expect(getRooms.mock.calls.length).toBeLessThanOrEqual(1)
    expect(getRoom.mock.calls.length).toBeLessThanOrEqual(3)
  })
})
