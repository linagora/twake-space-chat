import { type MSC3575RoomData } from 'matrix-js-sdk/lib/sliding-sync'
import { type IStateEvent } from 'matrix-js-sdk/lib/sync-accumulator'

import { aRoom } from '@/test/builders'

import {
  getParentSpaceIds,
  getSpaceRooms,
  normalizeSlidingSyncRoom,
  type SlidingSyncRoomSnapshot
} from './normalizeSlidingSyncRoom'

const SPACE_ID = '!space:twake.app'
const ROOM_ID = '!room:twake.app'

const makeStateEvent = (
  type: string,
  content: Record<string, unknown>,
  stateKey = ''
): IStateEvent => ({
  type,
  content,
  state_key: stateKey,
  event_id: `$${type}${stateKey}`,
  sender: '@alice:twake.app',
  origin_server_ts: 0
})

const makeMessage = (
  eventId: string,
  threadRootId?: string
): MSC3575RoomData['timeline'][number] => ({
  type: 'm.room.message',
  content: {
    msgtype: 'm.text',
    body: 'hello',
    ...(threadRootId && {
      'm.relates_to': { rel_type: 'm.thread', event_id: threadRootId }
    })
  },
  event_id: eventId,
  sender: '@alice:twake.app',
  origin_server_ts: 0
})

const makeRoomData = (
  overrides: Partial<MSC3575RoomData> = {}
): Partial<MSC3575RoomData> => ({
  name: 'General',
  initial: true,
  required_state: [makeStateEvent('m.room.create', {})],
  timeline: [],
  ...overrides
})

describe('normalizeSlidingSyncRoom', () => {
  it('maps a room where everyone posts to a discussion', () => {
    const { room } = normalizeSlidingSyncRoom(ROOM_ID, makeRoomData())

    expect(room).toEqual(aRoom({ id: ROOM_ID, createdAt: 0 }))
  })

  it('maps a room where posting is restricted to a broadcast', () => {
    const { room } = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({
        required_state: [
          makeStateEvent('m.room.power_levels', { events_default: 50 })
        ]
      })
    )

    expect(room.kind).toBe('broadcast')
    expect(room.postPowerLevel).toBe(50)
  })

  it('maps a room where only messages are restricted to a broadcast', () => {
    const { room } = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({
        required_state: [
          makeStateEvent('m.room.power_levels', {
            events_default: 0,
            events: { 'm.room.message': 50 }
          })
        ]
      })
    )

    expect(room.kind).toBe('broadcast')
    expect(room.postPowerLevel).toBe(50)
  })

  it('maps a room created as a voice room, and keeps it between responses (D61)', () => {
    const first = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({
        required_state: [
          makeStateEvent('m.room.create', { type: 'app.twake.chat.voice_room' })
        ]
      })
    )
    const next = normalizeSlidingSyncRoom(ROOM_ID, { name: 'Lounge' }, first)

    expect(first.room.isVoice).toBe(true)
    expect(first.room.isSpace).toBe(false)
    expect(next.room.isVoice).toBe(true)
    expect(
      normalizeSlidingSyncRoom(ROOM_ID, makeRoomData()).room.isVoice
    ).toBeUndefined()
  })

  it('dates the room by its m.room.create, and keeps it between responses', () => {
    const create = {
      ...makeStateEvent('m.room.create', {}),
      origin_server_ts: 1_791_460_800_000
    }
    const first = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({ required_state: [create] })
    )
    const next = normalizeSlidingSyncRoom(ROOM_ID, { name: 'Lounge' }, first)

    expect(first.room.createdAt).toBe(1_791_460_800_000)
    expect(next.room.createdAt).toBe(1_791_460_800_000)
  })

  it('knows an encrypted room, and keeps it between responses', () => {
    const first = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({
        required_state: [
          makeStateEvent('m.room.encryption', {
            algorithm: 'm.megolm.v1.aes-sha2'
          })
        ]
      })
    )
    const next = normalizeSlidingSyncRoom(ROOM_ID, { name: 'Secret' }, first)

    expect(first.room.isEncrypted).toBe(true)
    expect(next.room.isEncrypted).toBe(true)
    expect(
      normalizeSlidingSyncRoom(ROOM_ID, makeRoomData()).room.isEncrypted
    ).toBeUndefined()
  })

  it('knows a room with its GIFs off, until its owner turns them back on (D145)', () => {
    const off = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({
        required_state: [
          makeStateEvent('app.twake.chat.gifs', { enabled: false })
        ]
      })
    )
    const kept = normalizeSlidingSyncRoom(ROOM_ID, { name: 'Calm' }, off)
    const on = normalizeSlidingSyncRoom(
      ROOM_ID,
      {
        required_state: [
          makeStateEvent('app.twake.chat.gifs', { enabled: true })
        ]
      },
      kept
    )

    expect(off.room.gifsOff).toBe(true)
    expect(kept.room.gifsOff).toBe(true)
    expect(on.room.gifsOff).toBeUndefined()
  })

  it('maps a direct room and a space', () => {
    const direct = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({ is_dm: true })
    )
    const space = normalizeSlidingSyncRoom(
      SPACE_ID,
      makeRoomData({
        required_state: [makeStateEvent('m.room.create', { type: 'm.space' })]
      })
    )

    expect(direct.room.kind).toBe('direct')
    expect(space.room.isSpace).toBe(true)
  })

  it('reads the unread counts and the latest message of the timeline', () => {
    const { readState } = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({
        notification_count: 3,
        highlight_count: 1,
        timeline: [
          makeMessage('$first'),
          makeMessage('$last'),
          makeStateEvent('m.room.topic', { topic: 'Welcome' })
        ]
      })
    )

    expect(readState.main).toEqual({
      unreadCount: 3,
      mentionCount: 1,
      latestEventId: '$last'
    })
  })

  it('points the main timeline at its own latest message, not at a thread reply', () => {
    const { readState } = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({
        timeline: [makeMessage('$main'), makeMessage('$reply', '$main')]
      })
    )

    expect(readState.main.latestEventId).toBe('$main')
  })

  it('keeps what an incremental response does not repeat', () => {
    const initial = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({
        notification_count: 3,
        required_state: [
          makeStateEvent('m.room.power_levels', { events_default: 50 })
        ],
        timeline: [makeMessage('$first')]
      })
    )

    const updated = normalizeSlidingSyncRoom(
      ROOM_ID,
      { notification_count: 0 },
      initial
    )

    expect(updated.room).toEqual(initial.room)
    expect(updated.readState.main).toEqual({
      unreadCount: 0,
      mentionCount: 0,
      latestEventId: '$first'
    })
  })

  it('keeps the name of a room when a member joins it', () => {
    const initial = normalizeSlidingSyncRoom(ROOM_ID, makeRoomData())
    // Synapse: `heroes` without `name`, the name did not change
    const heroes = [{ user_id: '@bob:twake.app', displayname: 'bob' }]

    const joined = normalizeSlidingSyncRoom(ROOM_ID, { heroes }, initial)
    expect(joined.room.name).toBe('General')

    // The name removed: the members name the room again
    const unnamed = normalizeSlidingSyncRoom(
      ROOM_ID,
      { heroes, required_state: [makeStateEvent('m.room.name', {})] },
      joined
    )
    expect(unnamed.room.name).toBe('bob')
  })

  it('adds and removes the children of a space', () => {
    const initial = normalizeSlidingSyncRoom(
      SPACE_ID,
      makeRoomData({
        required_state: [
          makeStateEvent('m.room.create', { type: 'm.space' }),
          makeStateEvent('m.space.child', { via: ['twake.app'] }, '!a'),
          makeStateEvent('m.space.child', { via: ['twake.app'] }, '!b')
        ]
      })
    )

    const updated = normalizeSlidingSyncRoom(
      SPACE_ID,
      { required_state: [makeStateEvent('m.space.child', {}, '!a')] },
      initial
    )

    expect(initial.childRoomIds).toEqual(['!a', '!b'])
    expect(updated.childRoomIds).toEqual(['!b'])
    expect(updated.room.isSpace).toBe(true)
  })
})

describe('getSpaceRooms', () => {
  const makeSnapshots = (): Map<string, SlidingSyncRoomSnapshot> => {
    const makeSpace = (
      spaceId: string,
      childRoomIds: string[]
    ): SlidingSyncRoomSnapshot =>
      normalizeSlidingSyncRoom(
        spaceId,
        makeRoomData({
          required_state: [
            makeStateEvent('m.room.create', { type: 'm.space' }),
            ...childRoomIds.map(childRoomId =>
              makeStateEvent(
                'm.space.child',
                { via: ['twake.app'] },
                childRoomId
              )
            )
          ]
        })
      )
    return new Map([
      [SPACE_ID, makeSpace(SPACE_ID, ['!a', '!b', '!unknown'])],
      ['!other', makeSpace('!other', ['!b'])],
      ['!a', normalizeSlidingSyncRoom('!a', makeRoomData())],
      ['!b', normalizeSlidingSyncRoom('!b', makeRoomData())],
      ['!c', normalizeSlidingSyncRoom('!c', makeRoomData())]
    ])
  }

  it('lists the known children of the space with all their parents', () => {
    const rooms = getSpaceRooms(makeSnapshots(), SPACE_ID)

    expect(rooms.map(room => [room.id, room.parentSpaceIds])).toEqual([
      ['!a', [SPACE_ID]],
      ['!b', [SPACE_ID, '!other']]
    ])
  })

  it('lists nothing for a space it does not know', () => {
    expect(getSpaceRooms(makeSnapshots(), '!missing')).toEqual([])
  })
})

describe('getParentSpaceIds', () => {
  const space = normalizeSlidingSyncRoom(
    SPACE_ID,
    makeRoomData({
      required_state: [makeStateEvent('m.room.create', { type: 'm.space' })]
    })
  )
  const room = (parents: string[]): SlidingSyncRoomSnapshot =>
    normalizeSlidingSyncRoom(
      '!new',
      makeRoomData({
        required_state: parents.map(parent =>
          makeStateEvent('m.space.parent', { via: ['twake.app'] }, parent)
        )
      })
    )

  it('takes the space a new room names, before the space lists it', () => {
    const snapshots = new Map([
      [SPACE_ID, space],
      ['!new', room([SPACE_ID])]
    ])
    expect(getParentSpaceIds(snapshots, '!new')).toEqual([SPACE_ID])
  })

  it('ignores a named parent that is not a space of the user', () => {
    const snapshots = new Map([['!new', room(['!elsewhere'])]])
    expect(getParentSpaceIds(snapshots, '!new')).toEqual([])
  })
})
