import { EventType, MatrixError, createClient } from 'matrix-js-sdk'

import { type NewRoom } from '@/domain/roomManagement'

import { MatrixRoomManagement } from './MatrixRoomManagement'
import { buildCreateRoomOptions } from './roomCreation'
import { joined, makeStateRoom, ME } from './testing'

const SPACE = '!space:twake.app'
const base: NewRoom = {
  name: 'Dev',
  topic: '',
  kind: 'discussion',
  parentSpaceId: SPACE
}

/** The space as the client knows it, if it does, with the rights of the user. */
function fakeClient(space: 'owner' | 'member' | 'unsynced'): {
  create: jest.SpyInstance
  send: jest.SpyInstance
  rooms: MatrixRoomManagement
} {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  const room =
    space === 'unsynced'
      ? null
      : makeStateRoom([
          { type: EventType.RoomCreate, content: { type: 'm.space' } },
          {
            type: EventType.RoomPowerLevels,
            content: { users: { [ME]: space === 'owner' ? 100 : 0 } }
          },
          ...joined(ME)
        ])
  jest.spyOn(client, 'getRoom').mockReturnValue(room)
  const create = jest
    .spyOn(client, 'createRoom')
    .mockResolvedValue({ room_id: '!new:twake.app' })
  const send = jest.spyOn(client, 'sendStateEvent').mockResolvedValue({
    event_id: '$e'
  })
  return { create, send, rooms: new MatrixRoomManagement(client) }
}

afterEach(() => jest.restoreAllMocks())

describe('saveRoom in a space the user cannot add to', () => {
  it('is refused before anything is created', async () => {
    const { create, rooms } = fakeClient('member')

    await expect(rooms.saveRoom(base)).resolves.toEqual({
      ok: false,
      error: 'forbidden'
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('goes through for who may add channels', async () => {
    const { create, send, rooms } = fakeClient('owner')

    await expect(rooms.saveRoom(base)).resolves.toEqual({
      ok: true,
      roomId: '!new:twake.app'
    })
    expect(create).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledWith(
      SPACE,
      EventType.SpaceChild,
      { via: ['twake.app'] },
      '!new:twake.app'
    )
  })

  it('leaves a space not synced yet to the server', async () => {
    const { create, rooms } = fakeClient('unsynced')

    await expect(rooms.saveRoom(base)).resolves.toMatchObject({ ok: true })
    expect(create).toHaveBeenCalledTimes(1)
  })
})

describe('saveRoom outside a space', () => {
  it('creates the room without a link to any space', async () => {
    const { create, send, rooms } = fakeClient('member')

    await expect(
      rooms.saveRoom({ ...base, parentSpaceId: null })
    ).resolves.toEqual({ ok: true, roomId: '!new:twake.app' })
    expect(create).toHaveBeenCalledTimes(1)
    expect(send).not.toHaveBeenCalled()
  })

  it.each([
    [403, 'forbidden'],
    [404, 'not_found'],
    [500, 'request_failed']
  ])('says why a %s failed', async (status, error) => {
    const { create, rooms } = fakeClient('member')
    create.mockRejectedValue(new MatrixError({ errcode: 'M_X' }, status))

    await expect(
      rooms.saveRoom({ ...base, parentSpaceId: null })
    ).resolves.toEqual({ ok: false, error })
  })

  it('says the address of a Broadcast is taken', async () => {
    const { create, rooms } = fakeClient('member')
    create.mockRejectedValue(new MatrixError({ errcode: 'M_ROOM_IN_USE' }, 400))

    await expect(
      rooms.saveRoom({ ...base, parentSpaceId: null })
    ).resolves.toEqual({ ok: false, error: 'address_taken' })
  })
})

describe('buildCreateRoomOptions of a Broadcast', () => {
  const page = (
    access: 'open' | 'invite' | 'approval',
    allowsReactions = false
  ): NewRoom => ({
    ...base,
    kind: 'page',
    parentSpaceId: null,
    page: { access, allowsReactions, slug: 'figaro' }
  })
  const types = (room: NewRoom): unknown[] =>
    (buildCreateRoomOptions(room).initial_state ?? []).map(e => e.type)

  it('lets moderators post alone, in a channel kind too', () => {
    expect(
      buildCreateRoomOptions({ ...base, kind: 'broadcast' })
        .power_level_content_override?.events_default
    ).toBe(50)
    expect(
      buildCreateRoomOptions(page('invite')).power_level_content_override
        ?.events_default
    ).toBe(50)
  })

  it('keeps a private Broadcast out of the directory, with no address', () => {
    const options = buildCreateRoomOptions(page('invite'))

    expect(String(options.preset)).toBe('private_chat')
    expect(options.visibility).toBeUndefined()
    expect(options.room_alias_name).toBeUndefined()
    expect(types(page('invite'))).toEqual([])
  })

  it('lists a Broadcast on approval and makes it a knock room', () => {
    const options = buildCreateRoomOptions(page('approval'))

    expect(String(options.visibility)).toBe('public')
    expect(String(options.preset)).toBe('private_chat')
    expect(options.initial_state).toEqual([
      {
        type: EventType.RoomJoinRules,
        state_key: '',
        content: { join_rule: 'knock' }
      }
    ])
  })

  it('opens an open Broadcast to anyone, at its address, with its public page', () => {
    const options = buildCreateRoomOptions(page('open'))

    expect(String(options.preset)).toBe('public_chat')
    expect(options.room_alias_name).toBe('figaro')
    expect(options.initial_state).toEqual([
      {
        type: EventType.RoomHistoryVisibility,
        state_key: '',
        content: { history_visibility: 'world_readable' }
      },
      {
        type: 'app.twake.chat.public_page',
        state_key: '',
        content: { enabled: true }
      }
    ])
  })

  it('lets followers react only when the Broadcast allows it', () => {
    const events = (room: NewRoom): Record<string, unknown> =>
      buildCreateRoomOptions(room).power_level_content_override?.events ?? {}

    expect(events(page('open', true))[EventType.Reaction]).toBe(0)
    expect(events(page('open', false))).not.toHaveProperty(EventType.Reaction)
  })

  it('types the room as a page and never puts it in a space', () => {
    const options = buildCreateRoomOptions({
      ...page('invite'),
      parentSpaceId: SPACE
    })

    expect(options.creation_content).toEqual({
      type: 'app.twake.chat.page'
    })
    expect(options.initial_state).toEqual([])
  })
})

describe('buildCreateRoomOptions of a room in a space', () => {
  it('keeps the topic only when there is one', () => {
    expect(buildCreateRoomOptions(base)).not.toHaveProperty('topic')
    expect(buildCreateRoomOptions({ ...base, topic: 'About' }).topic).toBe(
      'About'
    )
  })

  it('links the space and lets its members join, through the servers of both', () => {
    const state = buildCreateRoomOptions(base, 'twake.app').initial_state

    expect(state).toEqual([
      {
        type: EventType.SpaceParent,
        state_key: SPACE,
        content: { via: ['twake.app'], canonical: true }
      },
      {
        type: EventType.RoomJoinRules,
        state_key: '',
        content: {
          join_rule: 'restricted',
          allow: [{ type: 'm.room_membership', room_id: SPACE }]
        }
      }
    ])
  })

  it('lets everyone join a call, vote and answer an assistant', () => {
    const events =
      buildCreateRoomOptions(base).power_level_content_override?.events ?? {}

    expect(events).toMatchObject({
      'org.matrix.msc3401.call.member': 0,
      'm.poll.response': 0,
      'app.twake.chat.public_page': 100
    })
  })
})
