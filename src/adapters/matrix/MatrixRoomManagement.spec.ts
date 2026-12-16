import {
  type ICreateRoomStateEvent,
  EventTimeline,
  MatrixError,
  MatrixEvent,
  Room,
  RoomEvent,
  createClient
} from 'matrix-js-sdk'

import {
  buildCreateRoomOptions,
  hasCreators,
  isSpaceManaged,
  MatrixRoomManagement,
  ownershipTransferContent
} from './MatrixRoomManagement'
import { makeSpaceRoom, makeStateRoom } from './testing'

describe('isSpaceManaged', () => {
  it('knows the rooms of the bridge of Twake Space by their alias', () => {
    expect(isSpaceManaged('#twake-space-0f3a:twake.app')).toBe(true)
    expect(isSpaceManaged('#twake-space-0f3a-general:twake.app')).toBe(true)
    expect(isSpaceManaged('#design:twake.app')).toBe(false)
    expect(isSpaceManaged(null)).toBe(false)
  })
})

/** The state events of a new room; the SDK types them loosely. */
const stateOf = (
  options: ReturnType<typeof buildCreateRoomOptions>
): ICreateRoomStateEvent[] => options.initial_state ?? []

describe('buildCreateRoomOptions (DECISION.md D17)', () => {
  it('encrypts a private room on request, never a public one (D187)', () => {
    const room = {
      name: 'Group',
      topic: '',
      kind: 'discussion' as const,
      parentSpaceId: null
    }

    expect(
      stateOf(buildCreateRoomOptions({ ...room, isEncrypted: true })).map(
        event => event.type
      )
    ).toContain('m.room.encryption')
    expect(
      stateOf(
        buildCreateRoomOptions({ ...room, isEncrypted: true, isPublic: true })
      ).map(event => event.type)
    ).not.toContain('m.room.encryption')
    expect(stateOf(buildCreateRoomOptions(room))).toEqual([])
  })

  it('makes an open Broadcast public, listed, readable by anyone, at its address, without a public page (D90)', () => {
    const options = buildCreateRoomOptions({
      name: 'Le Figaro',
      topic: '',
      kind: 'page',
      parentSpaceId: null,
      page: { access: 'open', allowsReactions: true, slug: 'le-figaro' }
    })

    expect(options.creation_content).toEqual({ type: 'app.twake.chat.page' })
    expect(String(options.preset)).toBe('public_chat')
    expect(String(options.visibility)).toBe('public')
    expect(options.room_alias_name).toBe('le-figaro')
    expect(stateOf(options)).toEqual([
      {
        type: 'm.room.history_visibility',
        state_key: '',
        content: { history_visibility: 'world_readable' }
      }
      // no public page by default (2026-12-04): the owner turns it on later
    ])
    const levels = options.power_level_content_override as {
      events_default?: number
      events?: Record<string, number>
    }
    expect(levels.events_default).toBe(50)
    expect(levels.events?.['m.reaction']).toBe(0)
    expect(levels.events?.['app.twake.chat.public_page']).toBe(100)
  })

  it('makes a Broadcast on approval a knock room of the directory, without address nor public history', () => {
    const options = buildCreateRoomOptions({
      name: 'Club',
      topic: '',
      kind: 'page',
      parentSpaceId: null,
      page: { access: 'approval', allowsReactions: false, slug: 'club' }
    })

    expect(String(options.preset)).toBe('private_chat')
    expect(String(options.visibility)).toBe('public')
    expect(options.room_alias_name).toBeUndefined()
    expect(stateOf(options)).toEqual([
      {
        type: 'm.room.join_rules',
        state_key: '',
        content: { join_rule: 'knock' }
      }
    ])
    const levels = options.power_level_content_override as {
      events?: Record<string, number>
    }
    expect(levels.events?.['m.reaction']).toBeUndefined()
  })

  it('makes a Broadcast on invitation private and out of the directory', () => {
    const options = buildCreateRoomOptions({
      name: 'Board',
      topic: '',
      kind: 'page',
      parentSpaceId: null,
      page: { access: 'invite', allowsReactions: true, slug: 'board' }
    })

    expect(String(options.preset)).toBe('private_chat')
    expect(options.visibility).toBeUndefined()
    expect(stateOf(options)).toEqual([])
  })

  // A Broadcast in a Space (D688): the link to the space, and never a right of
  // entry for its members: the access chosen stays the only door
  describe('in a space', () => {
    const inSpace = (
      access: 'open' | 'approval' | 'invite'
    ): ReturnType<typeof buildCreateRoomOptions> =>
      buildCreateRoomOptions({
        name: 'Club',
        topic: '',
        kind: 'page',
        parentSpaceId: '!space:twake.app',
        page: { access, allowsReactions: true, slug: 'club' }
      })
    const parentLink = {
      type: 'm.space.parent',
      state_key: '!space:twake.app',
      content: { via: ['twake.app'], canonical: true }
    }
    const rules = (options: ReturnType<typeof inSpace>): unknown[] =>
      stateOf(options)
        .filter(event => event.type === 'm.room.join_rules')
        .map(event => event.content)

    it('links an open Broadcast to its space and keeps it public', () => {
      const options = inSpace('open')

      expect(stateOf(options)).toContainEqual(parentLink)
      expect(String(options.preset)).toBe('public_chat')
      expect(String(options.visibility)).toBe('public')
      expect(options.room_alias_name).toBe('club')
      expect(rules(options)).toEqual([])
    })

    it('links a Broadcast on approval to its space and keeps it knock', () => {
      const options = inSpace('approval')

      expect(stateOf(options)).toContainEqual(parentLink)
      expect(rules(options)).toEqual([{ join_rule: 'knock' }])
    })

    it('links a Broadcast on invitation to its space and keeps it invite only', () => {
      const options = inSpace('invite')

      expect(stateOf(options)).toContainEqual(parentLink)
      expect(String(options.preset)).toBe('private_chat')
      expect(rules(options)).toEqual([])
    })

    it('lists the new Broadcast in its space', async () => {
      const fake = createClient({
        baseUrl: 'https://matrix.twake.app',
        userId: '@alice:twake.app'
      })
      const create = jest
        .spyOn(fake, 'createRoom')
        .mockResolvedValue({ room_id: '!new:twake.app' })
      const send = jest.spyOn(fake, 'sendStateEvent').mockResolvedValue({
        event_id: '$e'
      })

      await expect(
        new MatrixRoomManagement(fake).saveRoom({
          name: 'Club',
          topic: '',
          kind: 'page',
          parentSpaceId: '!space:twake.app',
          page: { access: 'approval', allowsReactions: true, slug: '' }
        })
      ).resolves.toEqual({ ok: true, roomId: '!new:twake.app' })

      expect(JSON.stringify(create.mock.calls[0]?.[0])).toContain(
        'm.space.parent'
      )
      expect(send).toHaveBeenCalledWith(
        '!space:twake.app',
        'm.space.child',
        { via: ['twake.app'] },
        '!new:twake.app'
      )
    })
  })

  it('never makes the history of a public channel readable by anyone', () => {
    const options = buildCreateRoomOptions({
      name: 'Open',
      topic: '',
      kind: 'discussion',
      parentSpaceId: null,
      isPublic: true
    })

    expect(
      stateOf(options).some(event => event.type === 'm.room.history_visibility')
    ).toBe(false)
  })

  it('makes a channel in the clear, restricted to the members of its space', () => {
    const options = buildCreateRoomOptions({
      name: 'Dev',
      topic: '',
      kind: 'discussion',
      parentSpaceId: '!space:twake.app'
    })

    expect(stateOf(options).map(event => event.type)).toEqual([
      'm.space.parent',
      'm.room.join_rules'
    ])
    expect(stateOf(options)[1]?.content).toMatchObject({
      join_rule: 'restricted'
    })
    expect(String(options.preset)).toBe('private_chat')
    expect(options.visibility).toBeUndefined()
  })

  it('joins a space through the server of its id, or of the creator from room v12', () => {
    const viaOf = (parentSpaceId: string): unknown =>
      stateOf(
        buildCreateRoomOptions(
          { name: 'Dev', topic: '', kind: 'discussion', parentSpaceId },
          'twake.app'
        )
      )[0]?.content

    expect(viaOf('!space:other.org')).toMatchObject({
      via: ['other.org', 'twake.app']
    })
    // A room id of v12 is opaque: no server in it
    expect(viaOf('!Kx3vQ9fZ0aBcDeFgHiJkLmNoPqRsTuVwXyZ012345')).toMatchObject({
      via: ['twake.app']
    })
  })

  it('makes a channel outside a space in the clear, by invitation only', () => {
    const options = buildCreateRoomOptions({
      name: 'Dev',
      topic: 'Talk',
      kind: 'broadcast',
      parentSpaceId: null
    })

    expect(stateOf(options)).toEqual([])
    expect(options.topic).toBe('Talk')
    const levels = options.power_level_content_override as {
      events_default?: number
      events?: Record<string, number>
    }
    expect(levels.events_default).toBe(50)
    // A bot invited later may announce its commands (MSC4332)
    expect(levels.events?.['org.matrix.msc4332.commands']).toBe(0)
    // Every member votes in its polls (D54)
    expect(levels.events?.['org.matrix.msc3381.poll.response']).toBe(0)
    expect(levels.events?.['m.poll.response']).toBe(0)
  })

  it('does not encrypt a space: it holds channels, not a conversation', () => {
    const options = buildCreateRoomOptions({
      name: 'Team',
      topic: '',
      kind: 'space',
      parentSpaceId: null
    })

    expect(options.creation_content).toEqual({ type: 'm.space' })
    expect(stateOf(options)).toEqual([])
  })

  it('makes a public channel joinable by anyone and lists it in the directory (D42)', () => {
    const options = buildCreateRoomOptions({
      name: 'Lobby',
      topic: '',
      kind: 'discussion',
      parentSpaceId: '!space:twake.app',
      isPublic: true
    })

    expect(String(options.preset)).toBe('public_chat')
    expect(String(options.visibility)).toBe('public')
    // Public wins over the restriction to the members of the space
    expect(stateOf(options).map(event => event.type)).toEqual([
      'm.space.parent'
    ])
  })

  it('types a voice room in its creation, a channel where everyone posts (D61)', () => {
    const options = buildCreateRoomOptions({
      name: 'Lounge',
      topic: '',
      kind: 'voice',
      parentSpaceId: null
    })

    expect(options.creation_content).toEqual({
      type: 'app.twake.chat.voice_room'
    })
    expect(options.power_level_content_override?.events_default).toBeUndefined()
  })
})

describe('buildCreateRoomOptions of a forum room', () => {
  const forum = {
    name: 'Bugs & idées',
    topic: '',
    kind: 'forum' as const,
    parentSpaceId: null
  }

  it('types a forum room in its creation, in the clear unless asked', () => {
    const options = buildCreateRoomOptions(forum)

    expect(options.creation_content).toEqual({ type: 'app.twake.chat.forum' })
    expect(stateOf(options).map(event => event.type)).not.toContain(
      'm.room.encryption'
    )
    expect(
      stateOf(buildCreateRoomOptions({ ...forum, isEncrypted: true })).map(
        event => event.type
      )
    ).toContain('m.room.encryption')
  })

  it('lets every member write a post, and keeps the status to moderators', () => {
    const levels = buildCreateRoomOptions(forum)
      .power_level_content_override as {
      events_default?: number
      events?: Record<string, number>
    }

    expect(levels.events_default).toBeUndefined()
    expect(levels.events?.['app.twake.chat.forum_status']).toBe(50)
  })

  it('is made inside a space like any channel', () => {
    const options = buildCreateRoomOptions({
      ...forum,
      parentSpaceId: '!space:twake.app'
    })

    expect(stateOf(options).map(event => event.type)).toContain(
      'm.space.parent'
    )
  })
})

describe('MatrixRoomManagement.saveRoom in a space', () => {
  const forbidden = new MatrixError({ errcode: 'M_FORBIDDEN' }, 403)
  const client = (
    sendStateEvent: () => Promise<unknown>
  ): {
    leave: jest.SpyInstance
    forget: jest.SpyInstance
    rooms: MatrixRoomManagement
  } => {
    const fake = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: '@alice:twake.app'
    })
    jest
      .spyOn(fake, 'createRoom')
      .mockResolvedValue({ room_id: '!new:twake.app' })
    jest
      .spyOn(fake, 'sendStateEvent')
      .mockImplementation(sendStateEvent as never)
    const leave = jest.spyOn(fake, 'leave').mockResolvedValue({})
    const forget = jest.spyOn(fake, 'forget').mockResolvedValue({})
    return { leave, forget, rooms: new MatrixRoomManagement(fake) }
  }
  const room = {
    name: 'Dev',
    topic: '',
    kind: 'discussion' as const,
    parentSpaceId: '!space:twake.app'
  }

  it('leaves and forgets the new room when the space refuses it', async () => {
    const { leave, forget, rooms } = client(() => Promise.reject(forbidden))

    await expect(rooms.saveRoom(room)).resolves.toEqual({
      ok: false,
      error: 'forbidden'
    })
    expect(leave).toHaveBeenCalledWith('!new:twake.app')
    expect(forget).toHaveBeenCalledWith('!new:twake.app')
  })

  it('keeps the room once the space lists it', async () => {
    const { leave, rooms } = client(() => Promise.resolve({}))

    await expect(rooms.saveRoom(room)).resolves.toEqual({
      ok: true,
      roomId: '!new:twake.app'
    })
    expect(leave).not.toHaveBeenCalled()
  })

  it('marks the room suggested in its space only when asked', async () => {
    const send = jest.fn(() => Promise.resolve({}))
    const { rooms } = client(send)

    await rooms.saveRoom(room)
    await rooms.saveRoom({ ...room, isSuggested: true })

    expect(send.mock.calls.map(call => (call as unknown[])[2])).toEqual([
      { via: ['twake.app'] },
      { via: ['twake.app'], suggested: true }
    ])
  })
})

describe('transfer of ownership (D95, D680)', () => {
  it('is offered below room v12 only', () => {
    expect(hasCreators('10')).toBe(false)
    expect(hasCreators('11')).toBe(false)
    expect(hasCreators('12')).toBe(true)
    expect(hasCreators('org.matrix.hydra.11')).toBe(true)
  })

  it('moves the target to 100 and the owner to 80 (Admin) in one content, the rest kept', () => {
    expect(
      ownershipTransferContent(
        {
          ban: 50,
          users: { '@alice:t': 100, '@carl:t': 50 }
        },
        '@alice:t',
        '@bob:t'
      )
    ).toEqual({
      ban: 50,
      users: { '@alice:t': 80, '@bob:t': 100, '@carl:t': 50 }
    })
  })

  it('hands the room back: applied twice, Alice is at 100 and Bob at 80, the rest kept', () => {
    const there = ownershipTransferContent(
      { ban: 50, users: { '@alice:t': 100, '@carl:t': 50 } },
      '@alice:t',
      '@bob:t'
    )
    expect(ownershipTransferContent(there, '@bob:t', '@alice:t')).toEqual({
      ban: 50,
      users: { '@alice:t': 100, '@bob:t': 80, '@carl:t': 50 }
    })
  })

  it('sends a single power levels state event', async () => {
    const fake = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: '@alice:t'
    })
    jest.spyOn(fake, 'getRoom').mockReturnValue({
      getLiveTimeline: () => ({
        getState: () => ({
          getStateEvents: () => ({ getContent: () => ({ users: {} }) })
        })
      })
    } as never)
    const send = jest.spyOn(fake, 'sendStateEvent').mockResolvedValue({
      event_id: '$e'
    })

    await expect(
      new MatrixRoomManagement(fake).saveOwnershipTransfer('!r', '@bob:t')
    ).resolves.toEqual({ ok: true })

    expect(send).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledWith(
      '!r',
      'm.room.power_levels',
      { users: { '@bob:t': 100, '@alice:t': 80 } },
      ''
    )
  })
})

describe('MatrixRoomManagement.saveMembersAddChannels (D950)', () => {
  const run = async (
    enabled: boolean,
    levels: Record<string, unknown>
  ): Promise<jest.SpyInstance> => {
    const fake = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: '@alice:t'
    })
    jest.spyOn(fake, 'getRoom').mockReturnValue({
      getLiveTimeline: () => ({
        getState: () => ({
          getStateEvents: () => ({ getContent: () => levels })
        })
      })
    } as never)
    const send = jest.spyOn(fake, 'sendStateEvent').mockResolvedValue({
      event_id: '$e'
    })
    await expect(
      new MatrixRoomManagement(fake).saveMembersAddChannels('!s', enabled)
    ).resolves.toEqual({ ok: true })
    return send
  }

  it('on: m.space.child takes users_default, the rest of the content kept', async () => {
    const send = await run(true, {
      users_default: 10,
      state_default: 50,
      events: { 'm.room.name': 50 },
      users: { '@alice:t': 100 }
    })

    expect(send).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledWith(
      '!s',
      'm.room.power_levels',
      {
        users_default: 10,
        state_default: 50,
        events: { 'm.room.name': 50, 'm.space.child': 10 },
        users: { '@alice:t': 100 }
      },
      ''
    )
  })

  it('on, with no users_default: level 0', async () => {
    const send = await run(true, { users: { '@alice:t': 100 } })

    expect(send).toHaveBeenCalledWith(
      '!s',
      'm.room.power_levels',
      { users: { '@alice:t': 100 }, events: { 'm.space.child': 0 } },
      ''
    )
  })

  it('off: the key is removed, the other events kept', async () => {
    const send = await run(false, {
      users_default: 0,
      events: { 'm.room.name': 50, 'm.space.child': 0 }
    })

    expect(send).toHaveBeenCalledWith(
      '!s',
      'm.room.power_levels',
      { users_default: 0, events: { 'm.room.name': 50 } },
      ''
    )
  })

  it('answers not_found for a space the client does not know, and sends nothing', async () => {
    const fake = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: '@alice:t'
    })
    jest.spyOn(fake, 'getRoom').mockReturnValue(null)
    const send = jest.spyOn(fake, 'sendStateEvent')

    await expect(
      new MatrixRoomManagement(fake).saveMembersAddChannels('!nope', true)
    ).resolves.toEqual({ ok: false, error: 'not_found' })
    expect(send).not.toHaveBeenCalled()
  })

  it('off, with no other event: no key left to remove, the content stays valid', async () => {
    const send = await run(false, { events: { 'm.space.child': 0 } })

    const [, , content] = send.mock.calls[0] as [string, string, object]
    expect(JSON.stringify(content)).not.toContain('m.space.child')
  })
})

describe('MatrixRoomManagement.saveInviteAnswer', () => {
  const client = (
    isDirect: boolean,
    direct: Record<string, string[]>,
    server?: Record<string, string[]>
  ): {
    join: jest.SpyInstance
    save: jest.SpyInstance
    rooms: MatrixRoomManagement
  } => {
    const fake = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: '@alice:t'
    })
    const invite = {
      getContent: () => ({ membership: 'invite', is_direct: isDirect }),
      getSender: () => '@bob:t'
    }
    jest.spyOn(fake, 'getRoom').mockReturnValue({
      getMember: () => ({ events: { member: invite } })
    } as never)
    jest.spyOn(fake, 'getAccountData').mockReturnValue({
      getContent: () => direct
    } as never)
    jest
      .spyOn(fake, 'getAccountDataFromServer')
      .mockResolvedValue(server ?? direct)
    const join = jest.spyOn(fake, 'joinRoom').mockResolvedValue({} as never)
    const save = jest.spyOn(fake, 'setAccountData').mockResolvedValue({})
    return { join, save, rooms: new MatrixRoomManagement(fake) }
  }

  it('writes m.direct when it accepts an invitation to a direct room', async () => {
    const { join, save, rooms } = client(true, { '@carol:t': ['!c'] })

    await expect(rooms.saveInviteAnswer('!r', true)).resolves.toEqual({
      ok: true
    })
    expect(join).toHaveBeenCalledWith('!r')
    expect(save).toHaveBeenCalledWith('m.direct', {
      '@carol:t': ['!c'],
      '@bob:t': ['!r']
    })
  })

  it('keeps the other conversations of the server copy when the local one is empty', async () => {
    const { save, rooms } = client(true, {}, { '@carol:t': ['!c'] })

    await rooms.saveInviteAnswer('!r', true)

    expect(save).toHaveBeenCalledWith('m.direct', {
      '@carol:t': ['!c'],
      '@bob:t': ['!r']
    })
  })

  it('leaves m.direct alone for a group, or a room it already lists', async () => {
    const group = client(false, {})
    await group.rooms.saveInviteAnswer('!r', true)
    expect(group.save).not.toHaveBeenCalled()

    const known = client(true, { '@bob:t': ['!r'] })
    await known.rooms.saveInviteAnswer('!r', true)
    expect(known.save).not.toHaveBeenCalled()
  })
})

describe('MatrixRoomManagement.saveMemberInvite', () => {
  let sent: jest.SpyInstance
  const invite = (
    membership: string | undefined,
    profile: Promise<unknown> = Promise.resolve({})
  ): Promise<unknown> => {
    const fake = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: '@alice:t'
    })
    jest.spyOn(fake, 'getProfileInfo').mockReturnValue(profile as never)
    sent = jest
      .spyOn(fake, 'invite')
      .mockRejectedValue(new MatrixError({ errcode: 'M_FORBIDDEN' }, 403))
    jest.spyOn(fake, 'getRoom').mockReturnValue({
      getMember: () => (membership ? { membership } : null)
    } as never)
    return new MatrixRoomManagement(fake).saveMemberInvite('!r', '@bob:t')
  }

  it('says the invitee is banned or already there, not forbidden', async () => {
    await expect(invite('ban')).resolves.toEqual({ ok: false, error: 'banned' })
    await expect(invite('join')).resolves.toEqual({
      ok: false,
      error: 'already_member'
    })
    await expect(invite(undefined)).resolves.toEqual({
      ok: false,
      error: 'forbidden'
    })
  })

  it.each([
    ['nobody holds the id', 404, 'unknown_user'],
    ['its server fails', 500, 'server_unreachable'],
    ['its server cannot be reached', 502, 'server_unreachable']
  ])(
    'sends no invitation when %s (%i), and says %s: Synapse would wait minutes',
    async (_, status, error) => {
      await expect(
        invite(
          undefined,
          Promise.reject(new MatrixError({ errcode: 'M_UNKNOWN' }, status))
        )
      ).resolves.toEqual({ ok: false, error })
      expect(sent).not.toHaveBeenCalled()
    }
  )
})

describe('MatrixRoomManagement.saveAssistantAnswer (D156)', () => {
  const CONSENT = 'app.twake.chat.assistant_consent'
  const answer = (
    held: Promise<unknown>
  ): {
    get: jest.SpyInstance
    send: jest.SpyInstance
    saved: Promise<unknown>
  } => {
    const fake = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: '@bob:t'
    })
    const get = jest.spyOn(fake.http, 'authedRequest').mockReturnValue(held)
    const send = jest
      .spyOn(fake, 'sendStateEvent')
      .mockResolvedValue({ event_id: '$e' })
    const saved = new MatrixRoomManagement(fake).saveAssistantAnswer(
      '!r',
      '@bot_carol:t',
      true
    )
    return { get, send, saved }
  }

  it('keeps the answers the homeserver holds, the new one dated by its event', async () => {
    const { get, send, saved } = answer(
      Promise.resolve({
        content: { answers: { '@bot_alice:t': { accepted: true } } },
        origin_server_ts: 40
      })
    )

    await expect(saved).resolves.toEqual({ ok: true })
    expect(get).toHaveBeenCalledWith(
      'GET',
      `/rooms/!r/state/${CONSENT}/%40bob%3At`,
      { format: 'event' }
    )
    expect(send).toHaveBeenCalledWith(
      '!r',
      CONSENT,
      expect.objectContaining({
        answers: {
          '@bot_alice:t': { accepted: true, ts: 40 },
          '@bot_carol:t': { accepted: true }
        }
      }),
      '@bob:t'
    )
  })

  it('starts from the new answer alone when the user never answered', async () => {
    const { send, saved } = answer(
      Promise.reject(new MatrixError({ errcode: 'M_NOT_FOUND' }, 404))
    )

    await expect(saved).resolves.toEqual({ ok: true })
    expect(send).toHaveBeenCalledWith(
      '!r',
      CONSENT,
      expect.objectContaining({
        answers: { '@bot_carol:t': { accepted: true } }
      }),
      '@bob:t'
    )
  })
})

describe('MatrixRoomManagement.saveJoin', () => {
  const join = (error: MatrixError): Promise<unknown> => {
    const fake = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: '@alice:t'
    })
    jest.spyOn(fake, 'joinRoom').mockRejectedValue(error)
    return new MatrixRoomManagement(fake).saveJoin('!r:t')
  }

  it('reads a 403 and the 502 of an emptied room as a closed room', async () => {
    await expect(
      join(new MatrixError({ errcode: 'M_FORBIDDEN' }, 403))
    ).resolves.toEqual({ ok: false, error: 'forbidden' })
    await expect(
      join(new MatrixError({ errcode: 'M_UNKNOWN' }, 502))
    ).resolves.toEqual({ ok: false, error: 'not_found' })
  })
})

describe('MatrixRoomManagement archive of a ban', () => {
  it('keeps who banned the user and why', async () => {
    const fake = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: '@bob:t'
    })
    const save = jest.spyOn(fake, 'setAccountData').mockResolvedValue({})
    jest.spyOn(fake, 'getAccountData').mockReturnValue(undefined)
    new MatrixRoomManagement(fake)
    const member = {
      getSender: () => '@alice:t',
      getContent: () => ({ membership: 'ban', reason: 'Spam' })
    }
    const room = {
      roomId: '!r:t',
      name: 'Public',
      getMxcAvatarUrl: () => 'mxc://t/public',
      getMember: (id: string) =>
        id === '@bob:t' ? { events: { member } } : { name: 'Alice' }
    }

    fake.emit(RoomEvent.MyMembership, room as never, 'ban', 'join')
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(save).toHaveBeenCalledWith(
      'app.twake.chat.archived_rooms',
      expect.objectContaining({
        rooms: [
          expect.objectContaining({
            roomId: '!r:t',
            // Its picture, for the archive in the settings
            avatarUrl: 'mxc://t/public',
            ban: { by: 'Alice', reason: 'Spam' }
          })
        ]
      })
    )
  })
})

describe('MatrixRoomManagement.saveForget', () => {
  const entry = { roomId: '!r:t', name: 'Old', isDirect: false, leftAt: 1 }
  const setup = (
    forget: () => Promise<unknown>,
    save: () => Promise<unknown> = () => Promise.resolve({})
  ): { rooms: MatrixRoomManagement; saved: jest.SpyInstance } => {
    const fake = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: '@bob:t'
    })
    jest.spyOn(fake, 'forget').mockImplementation(forget as never)
    jest.spyOn(fake, 'getAccountData').mockReturnValue({
      getContent: () => ({ rooms: [entry] })
    } as never)
    const saved = jest
      .spyOn(fake, 'setAccountData')
      .mockImplementation(save as never)
    return { rooms: new MatrixRoomManagement(fake), saved }
  }

  it('drops the row of a room the server no longer knows', async () => {
    const { rooms, saved } = setup(() =>
      Promise.reject(new MatrixError({ errcode: 'M_NOT_FOUND' }, 404))
    )

    expect(await rooms.saveForget('!r:t')).toEqual({ ok: true })
    expect(saved).toHaveBeenCalledWith('app.twake.chat.archived_rooms', {
      rooms: []
    })
  })

  it('keeps the row when the server refuses', async () => {
    const { rooms, saved } = setup(() =>
      Promise.reject(new MatrixError({ errcode: 'M_UNKNOWN' }, 400))
    )

    expect(await rooms.saveForget('!r:t')).toEqual({
      ok: false,
      error: 'request_failed'
    })
    expect(saved).not.toHaveBeenCalled()
  })

  it('fails when the row cannot be dropped, so the user can try again', async () => {
    const { rooms } = setup(
      () => Promise.resolve({}),
      () => Promise.reject(new Error('offline'))
    )

    expect(await rooms.saveForget('!r:t')).toEqual({
      ok: false,
      error: 'request_failed'
    })
  })
})

describe('MatrixRoomManagement.saveDirectRoom', () => {
  /**
   * A real room `!dm:t` of Alice, as the sync loads it: these member events
   * (content, sender, unsigned), `summary` the counts of sliding sync.
   */
  async function aliceRoom(
    fake: ReturnType<typeof createClient>,
    members: {
      userId: string
      content: object
      sender: string
      unsigned?: object
    }[],
    summary?: { joined: number }
  ): Promise<Room> {
    const room = new Room('!dm:t', fake, '@alice:t')
    await room.addLiveEvents(
      members.map(
        ({ userId, content, sender, unsigned }) =>
          new MatrixEvent({
            type: 'm.room.member',
            state_key: userId,
            sender,
            event_id: `$member${userId.slice(1, 4)}`,
            room_id: '!dm:t',
            content,
            ...(unsigned && { unsigned })
          })
      ),
      { addToState: true }
    )
    if (summary) {
      // What the sliding sync of the SDK calls with its counts
      room.setMSC4186SummaryData([], summary.joined, 0)
    }
    room.updateMyMembership('join')
    return room
  }

  it('reuses the room of an is_direct invitation that m.direct lacks', async () => {
    const fake = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: '@alice:t',
      // The history asked of the server (PR #1379) and any request not faked fail at once
      fetchFn: () => Promise.reject(new Error('not faked'))
    })
    const room = await aliceRoom(fake, [
      {
        userId: '@alice:t',
        content: { membership: 'join' },
        sender: '@alice:t',
        unsigned: {
          prev_content: { membership: 'invite', is_direct: true },
          prev_sender: '@bob:t'
        }
      },
      { userId: '@bob:t', content: { membership: 'join' }, sender: '@bob:t' }
    ])
    jest.spyOn(fake, 'getRooms').mockReturnValue([room])
    jest
      .spyOn(fake, 'getRoom')
      .mockImplementation(id => (id === '!dm:t' ? room : null))
    jest.spyOn(fake, 'getAccountData').mockReturnValue(undefined)
    jest.spyOn(fake, 'getAccountDataFromServer').mockResolvedValue(null)
    jest.spyOn(fake, 'getJoinedRooms').mockResolvedValue({
      joined_rooms: ['!dm:t']
    })
    jest.spyOn(fake, 'setAccountData').mockResolvedValue({})
    const create = jest.spyOn(fake, 'createRoom')

    await expect(
      new MatrixRoomManagement(fake).saveDirectRoom('@bob:t')
    ).resolves.toEqual({ ok: true, roomId: '!dm:t' })
    expect(create).not.toHaveBeenCalled()
  })

  /** A room of m.direct with bob, where bob is `peer` (null: not loaded). */
  async function directWithBob(
    peer: string | null,
    count = 2
  ): Promise<{
    rooms: MatrixRoomManagement
    create: jest.SpyInstance
    invite: jest.SpyInstance
    profile: jest.SpyInstance
  }> {
    const fake = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: '@alice:t',
      // The history asked of the server (PR #1379) and any request not faked fail at once
      fetchFn: () => Promise.reject(new Error('not faked'))
    })
    const alice = {
      userId: '@alice:t',
      content: { membership: 'join' },
      sender: '@alice:t'
    }
    const room = peer
      ? await aliceRoom(fake, [
          alice,
          { userId: '@bob:t', content: { membership: peer }, sender: '@bob:t' }
        ])
      : // $LAZY: bob not loaded, the counts of the summary alone
        await aliceRoom(fake, [alice], { joined: count })
    jest.spyOn(fake, 'getRooms').mockReturnValue([room])
    jest
      .spyOn(fake, 'getRoom')
      .mockImplementation(id => (id === '!dm:t' ? room : null))
    jest
      .spyOn(fake, 'getAccountData')
      .mockReturnValue({ getContent: () => ({ '@bob:t': ['!dm:t'] }) } as never)
    const create = jest
      .spyOn(fake, 'createRoom')
      .mockResolvedValue({ room_id: '!new:t' })
    jest.spyOn(fake, 'getAccountDataFromServer').mockResolvedValue(null)
    jest
      .spyOn(fake, 'getJoinedRooms')
      .mockResolvedValue({ joined_rooms: ['!dm:t'] })
    jest.spyOn(fake, 'setAccountData').mockResolvedValue({})
    const invite = jest.spyOn(fake, 'invite').mockResolvedValue({})
    const profile = jest.spyOn(fake, 'getProfileInfo').mockResolvedValue({})
    return { rooms: new MatrixRoomManagement(fake), create, invite, profile }
  }

  it('reuses the room of a person not loaded yet ($LAZY), never a second one (D357)', async () => {
    const { rooms, create } = await directWithBob(null)

    await expect(rooms.saveDirectRoom('@bob:t')).resolves.toEqual({
      ok: true,
      roomId: '!dm:t'
    })
    await expect(rooms.fetchDirectRoomId('@bob:t')).resolves.toBe('!dm:t')
    expect(create).not.toHaveBeenCalled()
  })

  it('asks a person who left back into the same room (D357)', async () => {
    const { rooms, create, invite } = await directWithBob('leave', 1)

    // Not offered as the room with them until they are back
    await expect(rooms.fetchDirectRoomId('@bob:t')).resolves.toBeNull()
    await expect(rooms.saveDirectRoom('@bob:t')).resolves.toEqual({
      ok: true,
      roomId: '!dm:t'
    })
    expect(invite).toHaveBeenCalledWith('!dm:t', '@bob:t')
    expect(create).not.toHaveBeenCalled()
  })

  it('asks back a person whose leave is out of the sync, into the same room (D357)', async () => {
    const { rooms, create, invite } = await directWithBob(null, 1)

    await expect(rooms.saveDirectRoom('@bob:t')).resolves.toEqual({
      ok: true,
      roomId: '!dm:t'
    })
    expect(invite).toHaveBeenCalledWith('!dm:t', '@bob:t')
    expect(create).not.toHaveBeenCalled()
  })

  it('makes a new room when they cannot be asked back (banned, erased)', async () => {
    const { rooms, create, invite } = await directWithBob('leave', 1)
    invite.mockRejectedValue(new Error('forbidden'))

    await expect(rooms.saveDirectRoom('@bob:t')).resolves.toEqual({
      ok: true,
      roomId: '!new:t'
    })
    expect(create).toHaveBeenCalled()
  })

  it('opens the old room of a deactivated person: invite fails, profile 404 (D673)', async () => {
    const { rooms, create, invite, profile } = await directWithBob('leave', 1)
    invite.mockRejectedValue(new Error('forbidden'))
    profile.mockRejectedValue(new MatrixError({ errcode: 'M_NOT_FOUND' }, 404))

    await expect(rooms.saveDirectRoom('@bob:t')).resolves.toEqual({
      ok: true,
      roomId: '!dm:t'
    })
    expect(create).not.toHaveBeenCalled()
  })

  it.each([500, 502])(
    'opens the old room of a person gone whose server does not answer: invite fails, profile %i (D673)',
    async status => {
      const { rooms, create, invite, profile } = await directWithBob('leave', 1)
      invite.mockRejectedValue(new Error('forbidden'))
      profile.mockRejectedValue(
        new MatrixError({ errcode: 'M_UNKNOWN' }, status)
      )

      await expect(rooms.saveDirectRoom('@bob:t')).resolves.toEqual({
        ok: true,
        roomId: '!dm:t'
      })
      expect(create).not.toHaveBeenCalled()
    }
  )

  it.each([
    ['nobody holds the id', 404, 'unknown_user'],
    ['its server fails', 500, 'server_unreachable'],
    ['its server cannot be reached', 502, 'server_unreachable']
  ])(
    'makes no room when %s (%i), and says %s: Synapse would hold the request for minutes',
    async (_, status, error) => {
      const { rooms, create, profile } = await directWithBob(null, 0)
      profile.mockRejectedValue(
        new MatrixError({ errcode: 'M_UNKNOWN' }, status)
      )

      await expect(rooms.saveDirectRoom('@twake:ssdsd.com')).resolves.toEqual({
        ok: false,
        error
      })
      expect(create).not.toHaveBeenCalled()
    }
  )

  it('still makes the room of a person whose profile is hidden (403)', async () => {
    const { rooms, create, profile } = await directWithBob(null, 0)
    profile.mockRejectedValue(new MatrixError({ errcode: 'M_FORBIDDEN' }, 403))

    await expect(rooms.saveDirectRoom('@carol:t')).resolves.toEqual({
      ok: true,
      roomId: '!new:t'
    })
    expect(create).toHaveBeenCalled()
  })
})

describe('MatrixRoomManagement.saveRoomPublicPage (room directory apart, 2026-12-04)', () => {
  const switched = async (
    enabled: boolean
  ): Promise<{ result: unknown; calls: string[] }> => {
    const fake = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: '@alice:t'
    })
    const calls: string[] = []
    jest
      .spyOn(fake, 'setRoomDirectoryVisibility')
      .mockImplementation(async (_, visibility) => {
        calls.push(`directory ${visibility}`)
        return Promise.resolve({})
      })
    jest
      .spyOn(fake, 'sendStateEvent')
      .mockImplementation(async (_, type, content) => {
        calls.push(
          `${type} ${String((content as { enabled: boolean }).enabled)}`
        )
        return Promise.resolve({ event_id: '$e' })
      })
    const result = await new MatrixRoomManagement(fake).saveRoomPublicPage(
      '!r:t',
      enabled
    )
    return { result, calls }
  }

  it('turns the page on without touching the directory', async () => {
    await expect(switched(true)).resolves.toEqual({
      result: { ok: true },
      calls: ['app.twake.chat.public_page true']
    })
  })

  it('turns the page off without taking the room out of the directory', async () => {
    await expect(switched(false)).resolves.toEqual({
      result: { ok: true },
      calls: ['app.twake.chat.public_page false']
    })
  })
})

describe('MatrixRoomManagement.saveRoomAccess (D516)', () => {
  const saved = async (
    change: Parameters<MatrixRoomManagement['saveRoomAccess']>[1],
    { directoryRefuses = false } = {}
  ): Promise<{ result: unknown; calls: string[] }> => {
    const fake = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: '@alice:t'
    })
    const calls: string[] = []
    jest
      .spyOn(fake, 'setRoomDirectoryVisibility')
      .mockImplementation(async (_, visibility) => {
        calls.push(`directory ${visibility}`)
        if (directoryRefuses) {
          throw new MatrixError({ errcode: 'M_FORBIDDEN' }, 403)
        }
        return Promise.resolve({})
      })
    jest
      .spyOn(fake, 'sendStateEvent')
      .mockImplementation(async (_, type, content) => {
        calls.push(`${type} ${(content as { join_rule: string }).join_rule}`)
        return Promise.resolve({ event_id: '$e' })
      })
    const result = await new MatrixRoomManagement(fake).saveRoomAccess(
      '!r:t',
      change
    )
    return { result, calls }
  }

  it('makes the room public, then lists it', async () => {
    await expect(
      saved({ joinRule: 'public', isListed: true })
    ).resolves.toEqual({
      result: { ok: true },
      calls: ['m.room.join_rules public', 'directory public']
    })
  })

  it('takes the room out of the directory alone', async () => {
    await expect(saved({ isListed: false })).resolves.toEqual({
      result: { ok: true },
      calls: ['directory private']
    })
  })

  it('sets a knock rule alone', async () => {
    await expect(saved({ joinRule: 'knock' })).resolves.toEqual({
      result: { ok: true },
      calls: ['m.room.join_rules knock']
    })
  })

  it('says when the server refuses to publish the room', async () => {
    await expect(
      saved({ isListed: true }, { directoryRefuses: true })
    ).resolves.toEqual({
      result: { ok: false, error: 'listing_refused' },
      calls: ['directory public']
    })
  })
})

describe('fetchMembers', () => {
  const namesIn = async (room: Room): Promise<string[]> => {
    const fake = createClient({ baseUrl: 'https://matrix.test' })
    jest.spyOn(fake, 'getRoom').mockReturnValue(room)
    jest.spyOn(room, 'loadMembersIfNeeded').mockResolvedValue(true)
    const members = await new MatrixRoomManagement(fake).fetchMembers(
      room.roomId
    )
    return members.map(member => member.userId)
  }

  it('leaves out the bridge of Twake Space, whatever its name', async () => {
    await expect(
      namesIn(makeSpaceRoom('@matrixadmin:t', ['@alice:t']))
    ).resolves.toEqual(['@alice:t'])
  })

  it('keeps the creator of a room outside Twake Space', async () => {
    const room = makeSpaceRoom('@owner:t', ['@alice:t'])
    jest.spyOn(room, 'getCanonicalAlias').mockReturnValue('#design:t')

    await expect(namesIn(room)).resolves.toEqual(
      expect.arrayContaining(['@owner:t', '@alice:t'])
    )
  })

  describe('owner below room v12 (D680)', () => {
    const ownersIn = async (
      levels: Record<string, number>
    ): Promise<Record<string, { isOwner: boolean; isCreator: boolean }>> => {
      const room = makeSpaceRoom('@matrixadmin:t', ['@alice:t', '@bob:t'])
      jest.spyOn(room, 'getCanonicalAlias').mockReturnValue('#design:t')
      room
        .getLiveTimeline()
        .getState(EventTimeline.FORWARDS)
        ?.setStateEvents([
          new MatrixEvent({
            type: 'm.room.power_levels',
            state_key: '',
            sender: '@alice:t',
            event_id: '$pl',
            room_id: room.roomId,
            content: { users: levels }
          })
        ])
      const fake = createClient({ baseUrl: 'https://matrix.test' })
      jest.spyOn(fake, 'getRoom').mockReturnValue(room)
      jest.spyOn(room, 'loadMembersIfNeeded').mockResolvedValue(true)
      const members = await new MatrixRoomManagement(fake).fetchMembers(
        room.roomId
      )
      return Object.fromEntries(
        members.map(m => [
          m.userId,
          { isOwner: m.isOwner, isCreator: m.isCreator }
        ])
      )
    }

    it('marks the sole member at level 100 as the owner, not the creator', async () => {
      const flags = await ownersIn({ '@alice:t': 100, '@bob:t': 0 })
      expect(flags['@alice:t']).toEqual({
        isOwner: true,
        isCreator: false
      })
      expect(flags['@bob:t']).toEqual({
        isOwner: false,
        isCreator: false
      })
    })

    it('marks nobody when two members are at level 100', async () => {
      const flags = await ownersIn({ '@alice:t': 100, '@bob:t': 100 })
      expect(flags['@alice:t']?.isOwner).toBe(false)
      expect(flags['@bob:t']?.isOwner).toBe(false)
    })

    it('shows the old owner at 80 as Admin and the new one as Owner', async () => {
      const flags = await ownersIn({ '@alice:t': 80, '@bob:t': 100 })
      expect(flags['@alice:t']?.isOwner).toBe(false)
      expect(flags['@bob:t']).toEqual({
        isOwner: true,
        isCreator: false
      })
    })

    it('marks the creator of a room v12 as creator and owner', async () => {
      const room = makeSpaceRoom('@matrixadmin:t', ['@alice:t'])
      jest.spyOn(room, 'getCanonicalAlias').mockReturnValue('#design:t')
      room
        .getLiveTimeline()
        .getState(EventTimeline.FORWARDS)
        ?.setStateEvents([
          new MatrixEvent({
            type: 'm.room.create',
            state_key: '',
            sender: '@alice:t',
            event_id: '$create12',
            room_id: room.roomId,
            content: { room_version: '12' }
          })
        ])
      const fake = createClient({ baseUrl: 'https://matrix.test' })
      jest.spyOn(fake, 'getRoom').mockReturnValue(room)
      jest.spyOn(room, 'loadMembersIfNeeded').mockResolvedValue(true)
      const members = await new MatrixRoomManagement(fake).fetchMembers(
        room.roomId
      )
      const alice = members.find(m => m.userId === '@alice:t')
      expect(alice).toMatchObject({ isCreator: true, isOwner: true })
    })
  })
})

describe('fetchRoomEncryption', () => {
  const encryptedRoom = (): Room => {
    const room = makeStateRoom([
      {
        type: 'm.room.encryption',
        content: { algorithm: 'm.megolm.v1.aes-sha2' }
      }
    ])
    return room
  }
  const roomsOf = (room: Room | null): MatrixRoomManagement => {
    const client = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: '@alice:twake.app'
    })
    jest.spyOn(client, 'getRoom').mockReturnValue(room)
    return new MatrixRoomManagement(client)
  }

  it('says a room with an encryption state is encrypted', async () => {
    await expect(
      roomsOf(encryptedRoom()).fetchRoomEncryption('!room:twake.app')
    ).resolves.toBe(true)
  })

  it('says a clear room, or one the client does not know, is not', async () => {
    await expect(
      roomsOf(makeStateRoom([])).fetchRoomEncryption('!room:twake.app')
    ).resolves.toBe(false)
    await expect(
      roomsOf(null).fetchRoomEncryption('!room:twake.app')
    ).resolves.toBe(false)
  })
})
