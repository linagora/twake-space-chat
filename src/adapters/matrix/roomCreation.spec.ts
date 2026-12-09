import { EventType, MatrixError, createClient } from 'matrix-js-sdk'

import { MEETING_KEY } from '@/domain/extensions'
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

  it('marks the channel suggested in its space when asked', async () => {
    const { send, rooms } = fakeClient('owner')

    await rooms.saveRoom({ ...base, isSuggested: true })

    expect(send).toHaveBeenCalledWith(
      SPACE,
      EventType.SpaceChild,
      { via: ['twake.app'], suggested: true },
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

  it('opens an open Broadcast to anyone, at its address, listed, readable, with no public page', () => {
    const options = buildCreateRoomOptions(page('open'))

    expect(String(options.preset)).toBe('public_chat')
    expect(options.room_alias_name).toBe('figaro')
    expect(options.initial_state).toEqual([
      {
        type: EventType.RoomHistoryVisibility,
        state_key: '',
        content: { history_visibility: 'world_readable' }
      }
    ])
    expect(String(options.visibility)).toBe('public')
  })

  it('lets followers react only when the Broadcast allows it', () => {
    const events = (room: NewRoom): Record<string, unknown> =>
      buildCreateRoomOptions(room).power_level_content_override?.events ?? {}

    expect(events(page('open', true))[EventType.Reaction]).toBe(0)
    expect(events(page('open', false))).not.toHaveProperty(EventType.Reaction)
  })

  it('types the room as a page', () => {
    expect(buildCreateRoomOptions(page('invite')).creation_content).toEqual({
      type: 'app.twake.chat.page'
    })
  })

  it('without a space, a private Broadcast has no state at all', () => {
    expect(buildCreateRoomOptions(page('invite')).initial_state).toEqual([])
  })

  describe('in a space (D688)', () => {
    const inSpace = (access: 'open' | 'invite' | 'approval'): NewRoom => ({
      ...page(access),
      parentSpaceId: SPACE
    })
    const joinRules = (room: NewRoom): unknown[] =>
      (buildCreateRoomOptions(room).initial_state ?? []).filter(
        e => e.type === 'm.room.join_rules'
      )

    it('links the space with the servers of both, canonical', () => {
      const state = buildCreateRoomOptions(
        inSpace('invite'),
        'twake.app'
      ).initial_state

      expect(state).toEqual([
        {
          type: EventType.SpaceParent,
          state_key: SPACE,
          content: { via: ['twake.app'], canonical: true }
        }
      ])
    })

    it('never lets the members of the space join: access stays its own', () => {
      for (const access of ['invite', 'open', 'approval'] as const) {
        expect(JSON.stringify(joinRules(inSpace(access)))).not.toContain(
          'restricted'
        )
      }
    })

    it('keeps a Broadcast on approval a knock room and the open one public', () => {
      expect(joinRules(inSpace('approval'))).toEqual([
        {
          type: EventType.RoomJoinRules,
          state_key: '',
          content: { join_rule: 'knock' }
        }
      ])
      expect(String(buildCreateRoomOptions(inSpace('open')).preset)).toBe(
        'public_chat'
      )
      expect(
        (buildCreateRoomOptions(inSpace('open')).initial_state ?? []).map(
          e => e.type
        )
      ).toContain(EventType.SpaceParent)
    })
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

  // Issue #1375: the switches of the owner fell to `state_default` (50), so a
  // moderator turned the Scribe on in an encrypted channel (D215, D146)
  it('keeps the Scribe and the GIFs switches to the owner level, in every kind of room', () => {
    const broadcast: NewRoom = {
      ...base,
      kind: 'page',
      parentSpaceId: null,
      page: { access: 'open', allowsReactions: false, slug: 'figaro' }
    }
    for (const room of [base, { ...base, isEncrypted: true }, broadcast]) {
      const events =
        buildCreateRoomOptions(room).power_level_content_override?.events ?? {}

      expect(events).toMatchObject({
        'app.twake.chat.scribe': 100,
        'app.twake.chat.gifs': 100
      })
    }
  })
})

describe('buildCreateRoomOptions: who may join and what is encrypted (D187)', () => {
  const stateTypes = (room: NewRoom): unknown[] =>
    (buildCreateRoomOptions(room).initial_state ?? []).map(e => e.type)

  it('makes a public room public, listed in the directory, and open to all, in a space too', () => {
    for (const parentSpaceId of [null, SPACE]) {
      const options = buildCreateRoomOptions({
        ...base,
        parentSpaceId,
        isPublic: true
      })

      expect(String(options.preset)).toBe('public_chat')
      expect(String(options.visibility)).toBe('public')
      expect(
        stateTypes({ ...base, parentSpaceId, isPublic: true })
      ).not.toContain(EventType.RoomJoinRules)
    }
  })

  it('keeps a private room private and unlisted', () => {
    const options = buildCreateRoomOptions({ ...base, parentSpaceId: null })

    expect(String(options.preset)).toBe('private_chat')
    expect(options).not.toHaveProperty('visibility')
  })

  it('encrypts a room only when the creator asks, never a public one', () => {
    const encrypted = (room: Partial<NewRoom>): boolean =>
      stateTypes({ ...base, parentSpaceId: null, ...room }).includes(
        EventType.RoomEncryption
      )

    expect(encrypted({})).toBe(false)
    expect(encrypted({ isEncrypted: true })).toBe(true)
    expect(encrypted({ isEncrypted: true, isPublic: true })).toBe(false)
  })
})

describe('saveRoom, a Broadcast on a server that rewrites its power levels', () => {
  const NEW = '!new:twake.app'
  const page: NewRoom = {
    name: 'News',
    topic: '',
    kind: 'page',
    parentSpaceId: null,
    page: { access: 'invite', allowsReactions: false, slug: 'news' }
  }
  const channel: NewRoom = {
    ...base,
    kind: 'broadcast',
    parentSpaceId: null
  }

  /** The room as the server stored it: the levels it gives back. */
  function setup(stored: Record<string, unknown> | Error): {
    send: jest.SpyInstance
    rooms: MatrixRoomManagement
  } {
    const client = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: ME
    })
    jest.spyOn(client, 'getRoom').mockReturnValue(null)
    jest.spyOn(client, 'createRoom').mockResolvedValue({ room_id: NEW })
    // The server gives back the levels as last written: a later read sees
    // the write of an earlier step
    let current = stored
    const read = jest.spyOn(client, 'getStateEvent')
    if (stored instanceof Error) read.mockRejectedValue(stored)
    else read.mockImplementation(() => Promise.resolve(current as never))
    const send = jest
      .spyOn(client, 'sendStateEvent')
      .mockImplementation((_room, type, content) => {
        if (type === EventType.RoomPowerLevels)
          current = content as Record<string, unknown>
        return Promise.resolve({ event_id: '$e' })
      })
    return { send, rooms: new MatrixRoomManagement(client) }
  }

  const levelsSent = (send: jest.SpyInstance): Record<string, unknown>[] =>
    (send.mock.calls as readonly (readonly unknown[])[])
      .filter(call => call[1] === EventType.RoomPowerLevels)
      .map(call => call[2] as Record<string, unknown>)

  const rewritten = {
    users: { [ME]: 100 },
    users_default: 10,
    events_default: 10,
    state_default: 100,
    ban: 80,
    events: { 'm.room.name': 80 }
  }

  it.each([
    ['a Broadcast', page],
    ['a broadcast channel', channel]
  ])(
    'raises the level to post above the one of the members in %s',
    async (_name, room) => {
      const { send, rooms } = setup(rewritten)

      await expect(rooms.saveRoom(room)).resolves.toEqual({
        ok: true,
        roomId: NEW
      })

      // Posting is raised first, then the meetings state is opened on top of it
      const sent = levelsSent(send)
      expect(sent).toHaveLength(2)
      expect(sent[0]?.events_default).toBeGreaterThan(10)
      const last = sent[sent.length - 1] ?? {}
      expect(send).toHaveBeenLastCalledWith(
        NEW,
        EventType.RoomPowerLevels,
        last,
        ''
      )
      // The final levels hold both: no write erased the other
      expect(last.events_default).toBeGreaterThan(10)
      expect((last.events as Record<string, unknown>)[MEETING_KEY]).toBe(50)
      // Everything else the server stored stays as it was
      expect({
        ...last,
        events_default: 10,
        events: rewritten.events
      }).toEqual(rewritten)
    }
  )

  it('keeps members from posting when the server stores their level at the moderator one', async () => {
    const { send, rooms } = setup({
      ...rewritten,
      users_default: 60,
      events_default: 60
    })

    await rooms.saveRoom(page)

    const [content = {}] = levelsSent(send) as [Record<string, unknown>?]
    expect(content.events_default).toBeGreaterThan(60)
  })

  it('sends nothing more when the stored levels already keep members from posting', async () => {
    const { send, rooms } = setup({
      ...rewritten,
      users_default: 0,
      events_default: 50
    })

    await rooms.saveRoom(page)

    // Only the meetings level is written: posting is not touched
    const sent = levelsSent(send)
    expect(sent).toHaveLength(1)
    expect(sent[0]?.events_default).toBe(50)
    expect(sent[0]?.users_default).toBe(0)
  })

  it('leaves the levels of a plain channel as the server made them', async () => {
    const { send, rooms } = setup(rewritten)

    await rooms.saveRoom({ ...base, parentSpaceId: null })

    // Only the meetings level is added; posting levels stay as the server made them
    expect(levelsSent(send)).toEqual([
      {
        ...rewritten,
        events: { ...rewritten.events, [MEETING_KEY]: 50 }
      }
    ])
  })

  it('still creates the room when the stored levels cannot be read', async () => {
    const { rooms } = setup(new Error('offline'))

    await expect(rooms.saveRoom(page)).resolves.toEqual({
      ok: true,
      roomId: NEW
    })
  })
})

// Some homeservers (matrix.linagora.com) rewrite the power levels of
// `createRoom`: state_default 100, admins 80, our `events` dropped. Chat then
// opens the meetings state to the moderators of the new room, from what the
// server stored.
describe('saveRoom on a server that rewrites the power levels', () => {
  const REWRITTEN = {
    users: { [ME]: 100 },
    users_default: 0,
    events_default: 0,
    state_default: 100,
    events: { 'm.room.power_levels': 100 }
  }

  function made(): {
    send: jest.SpyInstance
    rooms: MatrixRoomManagement
  } {
    const client = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: ME
    })
    jest.spyOn(client, 'getRoom').mockReturnValue(null)
    jest
      .spyOn(client, 'createRoom')
      .mockResolvedValue({ room_id: '!new:twake.app' })
    jest.spyOn(client, 'getStateEvent').mockResolvedValue(REWRITTEN)
    const send = jest
      .spyOn(client, 'sendStateEvent')
      .mockResolvedValue({ event_id: '$e' })
    return { send, rooms: new MatrixRoomManagement(client) }
  }

  const levelsSent = (send: jest.SpyInstance): unknown[] =>
    send.mock.calls
      .filter(([, type]) => type === EventType.RoomPowerLevels)
      .map(([, , content]) => content as unknown)

  it.each(['discussion', 'voice'] as const)(
    'opens the meetings state to the moderators of a new %s room',
    async kind => {
      const { send, rooms } = made()

      await expect(
        rooms.saveRoom({ name: 'Dev', topic: '', kind, parentSpaceId: null })
      ).resolves.toEqual({ ok: true, roomId: '!new:twake.app' })

      expect(levelsSent(send)).toEqual([
        {
          ...REWRITTEN,
          events: { ...REWRITTEN.events, 'app.twake.chat.meeting': 50 }
        }
      ])
    }
  )

  it('does not touch the power levels of a new space', async () => {
    const { send, rooms } = made()

    await rooms.saveRoom({
      name: 'Team',
      topic: '',
      kind: 'space',
      parentSpaceId: null
    })

    expect(levelsSent(send)).toEqual([])
  })

  it('still creates the room when the change is refused', async () => {
    const { send, rooms } = made()
    send.mockRejectedValue(new MatrixError({ errcode: 'M_FORBIDDEN' }, 403))

    await expect(
      rooms.saveRoom({
        name: 'Dev',
        topic: '',
        kind: 'discussion',
        parentSpaceId: null
      })
    ).resolves.toEqual({ ok: true, roomId: '!new:twake.app' })
  })
})
