import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { NO_PERMISSIONS, type RoomMemberDetail } from '@/domain/roomManagement'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'

import {
  makeAcceptInvites,
  makeAdoptConversation,
  makeFetchConversationOf,
  makeAnswerInvite,
  makeFetchInvites,
  makeBanMember,
  makeReportRoom,
  makeSetMemberReadOnly,
  makeSetMemberRole,
  makeTransferOwnership,
  makeCreateRoom,
  makeFinishNewRoom,
  makeForgetRoom,
  makeInviteMember,
  makeSaveRoomAvatar,
  makeSaveRoomSettings,
  makeSetChannelGifs,
  makeSetMembersAddChannels,
  makeSetChannelScribe,
  makeEncryptRoom,
  makeFetchMembers,
  makeSetChannelPublicPage,
  makeSetChannelSuggestions,
  makeOpenMyNotes,
  makeStartDirectChat
} from './roomManagement'

const setup = (): {
  roomManagement: InMemoryRoomManagement
  analytics: InMemoryAnalytics
} => ({
  roomManagement: new InMemoryRoomManagement(),
  analytics: new InMemoryAnalytics()
})

describe('createRoom', () => {
  it('creates a channel in a space with a trimmed name, and tracks its kind only', async () => {
    const deps = setup()

    const result = await makeCreateRoom(deps)(
      {
        name: '  Design ',
        topic: ' UI ',
        kind: 'broadcast',
        parentSpaceId: '!s'
      },
      'pointer'
    )

    expect(result).toEqual({ ok: true, roomId: '!new1' })
    expect(deps.roomManagement.created).toEqual([
      { name: 'Design', topic: 'UI', kind: 'broadcast', parentSpaceId: '!s' }
    ])
    expect(deps.analytics.events).toEqual([
      {
        name: 'room_created',
        kind: 'broadcast',
        isInSpace: true,
        isPublic: false,
        isEncrypted: false,
        input: 'pointer'
      }
    ])
  })

  it('tracks an encrypted room, and never makes a public one encrypted (D187)', async () => {
    const deps = setup()
    const create = makeCreateRoom(deps)
    const room = {
      name: 'Group',
      topic: '',
      kind: 'discussion' as const,
      parentSpaceId: null
    }

    await create({ ...room, isEncrypted: true }, 'pointer')
    await create({ ...room, isEncrypted: true, isPublic: true }, 'pointer')

    expect(deps.analytics.events).toMatchObject([
      { name: 'room_created', isEncrypted: true, isPublic: false },
      { name: 'room_created', isEncrypted: false, isPublic: true }
    ])
  })

  it('refuses an empty name and tracks the failure', async () => {
    const deps = setup()

    const result = await makeCreateRoom(deps)(
      { name: ' ', topic: '', kind: 'space', parentSpaceId: null },
      'keyboard'
    )

    expect(result).toEqual({ ok: false, error: 'empty_name' })
    expect(deps.roomManagement.created).toEqual([])
    expect(deps.analytics.events.at(-1)).toEqual({
      name: 'room_create_failed',
      errorCode: 'empty_name'
    })
  })

  it('refuses a name past 100 characters (D351)', async () => {
    const deps = setup()

    const result = await makeCreateRoom(deps)(
      {
        name: 'x'.repeat(101),
        topic: '',
        kind: 'discussion',
        parentSpaceId: null
      },
      'keyboard'
    )

    expect(result).toEqual({ ok: false, error: 'name_too_long' })
    expect(deps.roomManagement.created).toEqual([])
  })
})

describe('startDirectChat', () => {
  it('starts a conversation with a Matrix id, and refuses anything else', async () => {
    const deps = setup()
    const start = makeStartDirectChat(deps)

    expect(await start('@bob:t', 'pointer')).toEqual({
      ok: true,
      roomId: '!dm-@bob:t'
    })
    expect(await start('bob', 'pointer')).toEqual({
      ok: false,
      error: 'invalid_user'
    })
    expect(JSON.stringify(deps.analytics.events)).not.toContain('bob')
  })
})

// PR #1379, rules 4 and 5: a room of two opened from the list becomes the
// conversation, and every room of two leads to the conversation
describe('fetchConversationOf', () => {
  it('gives the person of a direct room and the conversation with them, null for a group', async () => {
    const deps = setup()
    await deps.roomManagement.saveDirectRoom('@bob:test')
    const group = await deps.roomManagement.saveRoom({
      name: 'Project X',
      topic: '',
      kind: 'discussion',
      parentSpaceId: null
    })
    if (!group.ok) throw new Error(group.error)
    const fetchConversationOf = makeFetchConversationOf(deps)

    expect(await fetchConversationOf('!dm-@bob:test')).toEqual({
      peerId: '@bob:test',
      conversationRoomId: '!dm-@bob:test',
      formerRoomIds: []
    })
    expect(await fetchConversationOf(group.roomId)).toBeNull()
  })
})

describe('adoptConversation', () => {
  it('asks the port to make the room opened the conversation', async () => {
    const deps = setup()

    await makeAdoptConversation(deps)('!grp')

    expect(deps.roomManagement.adopted).toEqual(['!grp'])
  })

  it('never fails the open of the room when the adoption fails', async () => {
    const deps = setup()
    jest
      .spyOn(deps.roomManagement, 'saveConversationAdoption')
      .mockRejectedValue(new Error('server down'))

    await expect(makeAdoptConversation(deps)('!grp')).resolves.toBeUndefined()
  })
})

// PR #1379, measured on 2026-11-21: waiting for the whole room list (10 s at
// most) let a timer decide on a big account. The adapter chooses on the room
// index and the rooms it subscribes to: the use cases call the port at once,
// whatever the list has loaded, and a failure reaches the screen
describe('the use cases ask the port at once, the room list still loading', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('starts the conversation at once', async () => {
    const deps = setup()
    const save = jest.spyOn(deps.roomManagement, 'saveDirectRoom')

    const started = makeStartDirectChat(deps)('@bob:t', 'pointer')
    await jest.advanceTimersByTimeAsync(0)

    expect(save).toHaveBeenCalledWith('@bob:t')
    await expect(started).resolves.toEqual({ ok: true, roomId: '!dm-@bob:t' })
  })

  it('answers the error of the port, so that the screen says it and the person can try again', async () => {
    const deps = setup()
    const save = jest
      .spyOn(deps.roomManagement, 'saveDirectRoom')
      .mockResolvedValue({ ok: false, error: 'request_failed' })

    const started = makeStartDirectChat(deps)('@bob:t', 'pointer')
    await jest.advanceTimersByTimeAsync(0)

    expect(save).toHaveBeenCalled()
    await expect(started).resolves.toEqual({
      ok: false,
      error: 'request_failed'
    })
    expect(deps.analytics.events.at(-1)).toEqual({
      name: 'direct_room_create_failed',
      errorCode: 'request_failed'
    })
  })

  it('tracks a server that does not answer as such, never as an unknown account', async () => {
    const deps = setup()
    deps.roomManagement.unreachableUsers.add('@bob:down.example')

    const started = makeStartDirectChat(deps)('@bob:down.example', 'pointer')
    await jest.advanceTimersByTimeAsync(0)

    await expect(started).resolves.toEqual({
      ok: false,
      error: 'server_unreachable'
    })
    expect(deps.analytics.events.at(-1)).toEqual({
      name: 'direct_room_create_failed',
      errorCode: 'server_unreachable'
    })
  })

  it('asks for the adoption of the room opened at once', async () => {
    const deps = setup()

    void makeAdoptConversation(deps)('!grp')
    await jest.advanceTimersByTimeAsync(0)

    expect(deps.roomManagement.adopted).toEqual(['!grp'])
  })

  it('reads the conversation of a room at once', async () => {
    const deps = setup()
    await deps.roomManagement.saveDirectRoom('@bob:test')
    const read = jest.spyOn(deps.roomManagement, 'fetchConversationOf')

    const link = makeFetchConversationOf(deps)('!dm-@bob:test')
    await jest.advanceTimersByTimeAsync(0)

    expect(read).toHaveBeenCalledWith('!dm-@bob:test')
    await expect(link).resolves.toEqual({
      peerId: '@bob:test',
      conversationRoomId: '!dm-@bob:test',
      formerRoomIds: []
    })
  })

  it('fails the read of the conversation when the port fails, never answering no link: the screen asks again', async () => {
    const deps = setup()
    const read = jest
      .spyOn(deps.roomManagement, 'fetchConversationOf')
      .mockRejectedValue(new Error('room index unreadable'))

    const link = makeFetchConversationOf(deps)('!dm-@bob:test')
    const outcome = link.catch((error: unknown) => error)
    await jest.advanceTimersByTimeAsync(0)

    expect(read).toHaveBeenCalled()
    expect(await outcome).toEqual(new Error('room index unreadable'))
  })
})

describe('answerInvite', () => {
  it('accepts an invitation, which leaves the list', async () => {
    const deps = setup()
    deps.roomManagement.invites = [
      {
        roomId: '!r',
        name: 'R',
        inviterId: '@bob:t',
        isExternal: false,
        isSpace: false,
        isDirect: false
      }
    ]

    await makeAnswerInvite(deps)('!r', true, 'pointer')

    expect(deps.roomManagement.answers).toEqual([
      { roomId: '!r', accept: true }
    ])
    expect(await deps.roomManagement.fetchInvites()).toEqual([])
  })
})

describe('acceptInvites', () => {
  const base = {
    name: 'x',
    inviterId: '@bob:t',
    isExternal: false,
    isSpace: false,
    isDirect: false
  }

  it('joins every invitation of the own server, direct, group or space, but not from ignored people (D186)', async () => {
    const { roomManagement } = setup()
    roomManagement.invites = [
      { ...base, roomId: '!dm', isDirect: true },
      { ...base, roomId: '!group' },
      { ...base, roomId: '!space', isDirect: true, isSpace: true },
      { ...base, roomId: '!blocked', isDirect: true, isIgnored: true }
    ]

    const count = await makeAcceptInvites({ roomManagement })()

    expect(count).toBe(3)
    expect(roomManagement.answers).toEqual([
      { roomId: '!dm', accept: true },
      { roomId: '!group', accept: true },
      { roomId: '!space', accept: true }
    ])
  })

  it('leaves an invitation from another server to the person, direct, group or space', async () => {
    const { roomManagement } = setup()
    const far = { ...base, isExternal: true }
    roomManagement.invites = [
      { ...far, roomId: '!dm', isDirect: true },
      { ...far, roomId: '!group' },
      { ...far, roomId: '!space', isSpace: true }
    ]

    const count = await makeAcceptInvites({ roomManagement })()

    expect(count).toBe(0)
    expect(roomManagement.answers).toEqual([])
    expect(
      (await makeFetchInvites({ roomManagement })()).map(i => i.roomId)
    ).toEqual(['!dm', '!group', '!space'])
  })

  it('asks the person only about invitations from another server, never from ignored people', async () => {
    const { roomManagement } = setup()
    roomManagement.invites = [
      { ...base, roomId: '!near' },
      { ...base, roomId: '!far', isExternal: true },
      { ...base, roomId: '!blocked', isExternal: true, isIgnored: true }
    ]

    const invites = await makeFetchInvites({ roomManagement })()

    expect(invites.map(invite => invite.roomId)).toEqual(['!far'])
  })
})

describe('inviteMember', () => {
  it('reports what the server refuses', async () => {
    const deps = setup()
    deps.roomManagement.failWith('forbidden')

    const result = await makeInviteMember(deps)('!r', '@bob:t', 'pointer')

    expect(result).toEqual({ ok: false, error: 'forbidden' })
    expect(deps.analytics.events.at(-1)).toEqual({
      name: 'member_invite_failed',
      roomId: '!r',
      errorCode: 'forbidden'
    })
  })
})

describe('finishNewRoom', () => {
  it('invites the people picked and counts the ones that fail', async () => {
    const deps = setup()
    deps.roomManagement.unknownUsers.add('@ghost:t')

    const failed = await makeFinishNewRoom(deps)(
      '!r',
      { userIds: ['@bob:t', '@ghost:t'] },
      'pointer'
    )

    expect(failed).toEqual({ isPictureFailed: false, failedPeople: 1 })
    expect(deps.analytics.events.map(event => event.name)).toEqual(
      expect.arrayContaining(['member_invited', 'member_invite_failed'])
    )
  })
})

describe('saveRoomSettings and saveRoomAvatar', () => {
  it('saves a trimmed name, and refuses an empty one or a non-image avatar', async () => {
    const deps = setup()
    const save = makeSaveRoomSettings(deps)

    await save('!r', { name: ' New ' }, 'keyboard')
    const empty = await save('!r', { name: '' }, 'keyboard')
    const avatar = await makeSaveRoomAvatar(deps)(
      '!r',
      { name: 'a.pdf', mimeType: 'application/pdf', data: new Uint8Array([1]) },
      'pointer'
    )

    expect(deps.roomManagement.settings).toEqual([
      { roomId: '!r', name: 'New' }
    ])
    expect(empty).toEqual({ ok: false, error: 'empty_name' })
    expect(await save('!r', { name: 'x'.repeat(101) }, 'keyboard')).toEqual({
      ok: false,
      error: 'name_too_long'
    })
    expect(avatar).toEqual({ ok: false, error: 'not_an_image' })
  })
})

describe('moderation', () => {
  it('bans without asking for a reason', async () => {
    const deps = setup()

    await makeBanMember(deps)('!r', '@bob:t', 'pointer')

    expect(deps.roomManagement.banned).toEqual([
      { roomId: '!r', userId: '@bob:t' }
    ])
    expect(deps.analytics.events[0]).toEqual({
      name: 'member_banned',
      roomId: '!r',
      input: 'pointer'
    })
  })

  it('sets the level just below the one that posts, then the default', async () => {
    const deps = setup()
    const levels = { readOnlyLevel: -1, defaultLevel: 0 }

    await makeSetMemberReadOnly(deps)('!r', '@bob:t', true, levels, 'pointer')
    await makeSetMemberReadOnly(deps)('!r', '@bob:t', false, levels, 'pointer')

    expect(deps.roomManagement.levels.map(l => l.powerLevel)).toEqual([-1, 0])
  })
})

describe('setMemberRole', () => {
  /** A room made by another client: members post from level 10 (users_default 10). */
  const roomWithDefault10 = (): ReturnType<typeof setup> => {
    const deps = setup()
    deps.roomManagement.permissions.set('!r', {
      ...NO_PERMISSIONS,
      defaultLevel: 10
    })
    deps.roomManagement.memberJoins('!r', '@bob:t')
    return deps
  }

  const bobIn = async (
    deps: ReturnType<typeof setup>
  ): Promise<RoomMemberDetail | undefined> =>
    (await deps.roomManagement.fetchMembers('!r')).find(
      member => member.userId === '@bob:t'
    )

  it('gives « Member » the level of the room, never 0', async () => {
    const deps = roomWithDefault10()
    const setMemberRole = makeSetMemberRole(deps)

    await setMemberRole('!r', '@bob:t', 'moderator', 'pointer')
    expect(await setMemberRole('!r', '@bob:t', 'member', 'pointer')).toEqual({
      ok: true
    })

    expect(await bobIn(deps)).toMatchObject({ powerLevel: 10, role: 'member' })
  })

  it('asks for the room default for « Member », not a level of its own', async () => {
    const deps = setup()

    await makeSetMemberRole(deps)('!r', '@bob:t', 'member', 'pointer')

    expect(deps.roomManagement.levels).toEqual([
      { roomId: '!r', userId: '@bob:t', powerLevel: null }
    ])
  })

  it('gives a moderator 50 and an admin 80, below the owner who keeps 100 (D680, #1206)', async () => {
    const deps = roomWithDefault10()
    const setMemberRole = makeSetMemberRole(deps)

    await setMemberRole('!r', '@bob:t', 'moderator', 'pointer')
    expect(await bobIn(deps)).toMatchObject({
      powerLevel: 50,
      role: 'moderator'
    })

    await setMemberRole('!r', '@bob:t', 'admin', 'pointer')
    expect(await bobIn(deps)).toMatchObject({ powerLevel: 80, role: 'admin' })
  })

  it('tracks the role given', async () => {
    const deps = roomWithDefault10()

    await makeSetMemberRole(deps)('!r', '@bob:t', 'member', 'keyboard')

    expect(deps.analytics.events).toEqual([
      {
        name: 'member_role_changed',
        roomId: '!r',
        role: 'member',
        input: 'keyboard'
      }
    ])
  })
})

describe('transferOwnership', () => {
  it('hands the room over in one write and tracks it, or tracks the failure', async () => {
    const deps = setup()

    expect(
      await makeTransferOwnership(deps)('!r', '@bob:t', 'pointer')
    ).toEqual({ ok: true })
    deps.roomManagement.failWith('forbidden')
    await makeTransferOwnership(deps)('!r', '@bob:t', 'pointer')

    expect(deps.roomManagement.transfers).toEqual([
      { roomId: '!r', userId: '@bob:t' }
    ])
    expect(deps.analytics.events.map(event => event.name)).toEqual([
      'ownership_transferred',
      'ownership_transferred',
      'ownership_transfer_failed'
    ])
  })
})

describe('reportRoom', () => {
  it('sends the trimmed reason and tracks only whether there is one', async () => {
    const deps = setup()

    await makeReportRoom(deps)('!r', ' spam ', 'pointer')

    expect(deps.roomManagement.reports).toEqual([
      { roomId: '!r', reason: 'spam' }
    ])
    expect(deps.analytics.events).toEqual([
      { name: 'room_reported', roomId: '!r', hasReason: true, input: 'pointer' }
    ])
  })
})

describe('forgetRoom', () => {
  it('forgets the room and tracks it, or tracks the failure', async () => {
    const deps = setup()

    expect(await makeForgetRoom(deps)('!old', 'pointer')).toEqual({ ok: true })
    deps.roomManagement.failWith('forbidden')
    expect(await makeForgetRoom(deps)('!old', 'pointer')).toEqual({
      ok: false,
      error: 'forbidden'
    })

    expect(deps.roomManagement.forgotten).toEqual(['!old'])
    expect(deps.analytics.events.map(event => event.name)).toEqual([
      'room_forgotten',
      'room_forgotten',
      'room_forget_failed'
    ])
  })
})

describe('suggestions of a channel (D74)', () => {
  const listener = '@twake-assistant:example.com'

  it('invites the listener to every room it creates, in a space or not', async () => {
    const deps = { ...setup(), suggestionsUserId: listener }
    const create = makeCreateRoom(deps)

    await create(
      { name: 'Team', topic: '', kind: 'space', parentSpaceId: null },
      'pointer'
    )
    await create(
      { name: 'Dev', topic: '', kind: 'discussion', parentSpaceId: '!s' },
      'pointer'
    )
    await create(
      { name: 'Loose', topic: '', kind: 'discussion', parentSpaceId: null },
      'pointer'
    )

    // The space, its first channel, then the two others
    expect(deps.roomManagement.invited).toEqual([
      { roomId: '!new1', userId: listener },
      { roomId: '!new2', userId: listener },
      { roomId: '!new3', userId: listener },
      { roomId: '!new4', userId: listener }
    ])
  })

  it('names the first channel of a new space like the space, suggested, open to its members', async () => {
    const deps = setup()

    const result = await makeCreateRoom(deps)(
      { name: 'Team', topic: '', kind: 'space', parentSpaceId: null },
      'pointer'
    )

    expect(result).toEqual({ ok: true, roomId: '!new1' })
    expect(deps.roomManagement.created[1]).toEqual({
      name: 'Team',
      topic: '',
      kind: 'discussion',
      parentSpaceId: '!new1',
      isSuggested: true
    })
  })

  it('encrypts the first channel of a space that is encrypted', async () => {
    const deps = setup()

    await makeCreateRoom(deps)(
      {
        name: 'Team',
        topic: '',
        kind: 'space',
        parentSpaceId: null,
        isEncrypted: true
      },
      'pointer'
    )

    expect(deps.roomManagement.created[1]).toMatchObject({
      name: 'Team',
      isEncrypted: true
    })
  })

  describe('a Broadcast (D688)', () => {
    const broadcast = (
      parentSpaceId: string | null,
      page: { access: 'open' | 'invite' | 'approval'; slug: string }
    ): Parameters<ReturnType<typeof makeCreateRoom>>[0] => ({
      name: 'News',
      topic: '',
      kind: 'page',
      parentSpaceId,
      page: { allowsReactions: false, ...page }
    })

    it('goes to the space it is created in, tracked as in a space', async () => {
      const deps = setup()

      const result = await makeCreateRoom(deps)(
        broadcast('!space', { access: 'invite', slug: '' }),
        'pointer'
      )

      expect(result).toEqual({ ok: true, roomId: '!new1' })
      expect(deps.roomManagement.created).toMatchObject([
        { kind: 'page', parentSpaceId: '!space' }
      ])
      expect(deps.analytics.events).toMatchObject([
        { name: 'room_created', kind: 'page', isInSpace: true }
      ])
    })

    it('stays in no space when it was created in none', async () => {
      const deps = setup()

      await makeCreateRoom(deps)(
        broadcast(null, { access: 'invite', slug: '' }),
        'pointer'
      )

      expect(deps.roomManagement.created).toMatchObject([
        { kind: 'page', parentSpaceId: null }
      ])
      expect(deps.analytics.events).toMatchObject([
        { kind: 'page', isInSpace: false }
      ])
    })

    it('refuses an open one with a bad address, and creates nothing', async () => {
      const deps = setup()

      const result = await makeCreateRoom(deps)(
        broadcast('!space', { access: 'open', slug: 'Le Figaro!' }),
        'pointer'
      )

      expect(result).toEqual({ ok: false, error: 'invalid_address' })
      expect(deps.roomManagement.created).toEqual([])
    })

    it('creates an open one with a good address, and tracks its access', async () => {
      const deps = setup()

      const result = await makeCreateRoom(deps)(
        broadcast('!space', { access: 'open', slug: 'le-figaro' }),
        'pointer'
      )

      expect(result).toEqual({ ok: true, roomId: '!new1' })
      expect(deps.analytics.events).toMatchObject([
        { isPublic: true, access: 'open' }
      ])
    })

    it('does not ask an address of one that is not open', async () => {
      const deps = setup()

      const result = await makeCreateRoom(deps)(
        broadcast('!space', { access: 'approval', slug: '' }),
        'pointer'
      )

      expect(result).toEqual({ ok: true, roomId: '!new1' })
    })
  })

  it('gives another room no first channel', async () => {
    const deps = setup()

    await makeCreateRoom(deps)(
      { name: 'Dev', topic: '', kind: 'discussion', parentSpaceId: null },
      'pointer'
    )

    expect(deps.roomManagement.created).toHaveLength(1)
  })

  it('keeps the new space when its first channel fails', async () => {
    const deps = setup()
    const save = deps.roomManagement.saveRoom.bind(deps.roomManagement)
    let calls = 0
    deps.roomManagement.saveRoom = room => {
      calls += 1
      return calls === 1
        ? save(room)
        : Promise.resolve({ ok: false, error: 'forbidden' })
    }

    const result = await makeCreateRoom(deps)(
      { name: 'Team', topic: '', kind: 'space', parentSpaceId: null },
      'pointer'
    )

    expect(result).toEqual({ ok: true, roomId: '!new1' })
  })

  it('invites nobody without a listener, nor for a direct chat, nor when the creation fails', async () => {
    const none = setup()
    await makeCreateRoom(none)(
      { name: 'Team', topic: '', kind: 'space', parentSpaceId: null },
      'pointer'
    )
    expect(none.roomManagement.invited).toEqual([])

    const direct = { ...setup(), suggestionsUserId: listener }
    await makeStartDirectChat(direct)('@bob:example.com', 'pointer')
    expect(direct.roomManagement.invited).toEqual([])

    const failing = { ...setup(), suggestionsUserId: listener }
    failing.roomManagement.failWith('forbidden')
    await makeCreateRoom(failing)(
      { name: 'Team', topic: '', kind: 'space', parentSpaceId: null },
      'pointer'
    )
    expect(failing.roomManagement.invited).toEqual([])
  })

  it('turns the listener on by an invitation and off by a removal', async () => {
    const deps = { ...setup(), suggestionsUserId: listener }
    const set = makeSetChannelSuggestions(deps)

    await set('!r', true, 'pointer')
    await set('!r', false, 'keyboard')

    expect(deps.roomManagement.invited).toEqual([
      { roomId: '!r', userId: listener }
    ])
    expect(deps.roomManagement.removed).toEqual([
      { roomId: '!r', userId: listener }
    ])
    expect(deps.analytics.events).toEqual([
      { name: 'channel_suggestions_enabled', roomId: '!r', input: 'pointer' },
      { name: 'channel_suggestions_disabled', roomId: '!r', input: 'keyboard' }
    ])
  })

  it('refuses to turn the listener on in an encrypted room (D102)', async () => {
    const deps = { ...setup(), suggestionsUserId: listener }
    deps.roomManagement.encryptedRooms.push('!e')

    const result = await makeSetChannelSuggestions(deps)('!e', true, 'pointer')

    expect(result).toEqual({ ok: false, error: 'encrypted' })
    expect(deps.roomManagement.invited).toEqual([])
  })

  it('tracks a switch that fails', async () => {
    const deps = { ...setup(), suggestionsUserId: listener }
    deps.roomManagement.failWith('forbidden')

    const result = await makeSetChannelSuggestions(deps)('!r', false, 'pointer')

    expect(result).toEqual({ ok: false, error: 'forbidden' })
    expect(deps.analytics.events.at(-1)).toEqual({
      name: 'channel_suggestions_toggle_failed',
      roomId: '!r',
      errorCode: 'forbidden'
    })
  })
})

describe('setChannelGifs', () => {
  it('turns the GIFs of a channel off and back on (D146)', async () => {
    const deps = setup()
    const set = makeSetChannelGifs(deps)

    await set('!r', false, 'pointer')
    await set('!r', true, 'keyboard')

    expect(deps.roomManagement.gifs).toEqual([
      { roomId: '!r', enabled: false },
      { roomId: '!r', enabled: true }
    ])
    expect(deps.analytics.events).toEqual([
      { name: 'channel_gifs_disabled', roomId: '!r', input: 'pointer' },
      { name: 'channel_gifs_enabled', roomId: '!r', input: 'keyboard' }
    ])
  })

  it('tracks a switch that fails', async () => {
    const deps = setup()
    deps.roomManagement.failWith('forbidden')

    const result = await makeSetChannelGifs(deps)('!r', false, 'pointer')

    expect(result).toEqual({ ok: false, error: 'forbidden' })
    expect(deps.roomManagement.gifs).toEqual([])
    expect(deps.analytics.events.at(-1)).toEqual({
      name: 'channel_gifs_toggle_failed',
      roomId: '!r',
      errorCode: 'forbidden'
    })
  })
})

describe('setMembersAddChannels (D950)', () => {
  it('lets the members of a space add their channels, then stops it', async () => {
    const deps = setup()
    const set = makeSetMembersAddChannels(deps)

    await set('!space', true, 'pointer')
    await set('!space', false, 'keyboard')

    expect(deps.roomManagement.membersAddChannels).toEqual([
      { spaceId: '!space', enabled: true },
      { spaceId: '!space', enabled: false }
    ])
    expect(deps.analytics.events).toEqual([
      {
        name: 'space_members_add_channels_enabled',
        spaceId: '!space',
        input: 'pointer'
      },
      {
        name: 'space_members_add_channels_disabled',
        spaceId: '!space',
        input: 'keyboard'
      }
    ])
  })

  it('tracks a switch that fails', async () => {
    const deps = setup()
    deps.roomManagement.failWith('forbidden')

    const result = await makeSetMembersAddChannels(deps)(
      '!space',
      true,
      'pointer'
    )

    expect(result).toEqual({ ok: false, error: 'forbidden' })
    expect(deps.roomManagement.membersAddChannels).toEqual([])
    expect(deps.analytics.events.at(-1)).toEqual({
      name: 'space_members_add_channels_toggle_failed',
      spaceId: '!space',
      errorCode: 'forbidden'
    })
  })
})

describe('setChannelScribe', () => {
  it('turns the Scribe of an encrypted channel on and off (D215)', async () => {
    const deps = setup()
    const set = makeSetChannelScribe(deps)

    await set('!r', true, 'pointer')
    await set('!r', false, 'keyboard')

    expect(deps.roomManagement.scribes).toEqual([
      { roomId: '!r', enabled: true },
      { roomId: '!r', enabled: false }
    ])
    expect(deps.analytics.events).toEqual([
      { name: 'channel_scribe_enabled', roomId: '!r', input: 'pointer' },
      { name: 'channel_scribe_disabled', roomId: '!r', input: 'keyboard' }
    ])
  })

  it('tracks a switch that fails', async () => {
    const deps = setup()
    deps.roomManagement.failWith('forbidden')

    const result = await makeSetChannelScribe(deps)('!r', true, 'pointer')

    expect(result).toEqual({ ok: false, error: 'forbidden' })
    expect(deps.analytics.events.at(-1)).toEqual({
      name: 'channel_scribe_toggle_failed',
      roomId: '!r',
      errorCode: 'forbidden'
    })
  })
})

describe('setChannelPublicPage', () => {
  it('turns the public page of a channel on and off (D178)', async () => {
    const deps = setup()
    const set = makeSetChannelPublicPage(deps)

    await set('!r', true, 'pointer')
    await set('!r', false, 'keyboard')

    expect(deps.roomManagement.publicPageSwitches).toEqual([
      { roomId: '!r', enabled: true },
      { roomId: '!r', enabled: false }
    ])
    expect(deps.analytics.events).toEqual([
      { name: 'channel_public_page_enabled', roomId: '!r', input: 'pointer' },
      { name: 'channel_public_page_disabled', roomId: '!r', input: 'keyboard' }
    ])
  })

  it('tracks a switch that fails', async () => {
    const deps = setup()
    deps.roomManagement.failWith('forbidden')

    const result = await makeSetChannelPublicPage(deps)('!r', true, 'pointer')

    expect(result).toEqual({ ok: false, error: 'forbidden' })
    expect(deps.roomManagement.publicPageSwitches).toEqual([])
    expect(deps.analytics.events.at(-1)).toEqual({
      name: 'channel_public_page_toggle_failed',
      roomId: '!r',
      errorCode: 'forbidden'
    })
  })
})

describe('encryptRoom', () => {
  const listener = '@twake-assistant:example.com'

  it('turns the encryption of a room on (D203)', async () => {
    const deps = setup()

    await makeEncryptRoom(deps)('!r', 'pointer')

    expect(deps.roomManagement.encryptedRooms).toEqual(['!r'])
    expect(deps.analytics.events).toEqual([
      { name: 'room_encryption_enabled', roomId: '!r', input: 'pointer' }
    ])
  })

  it('removes the suggestions listener when the room becomes encrypted', async () => {
    const deps = setup()
    deps.roomManagement.members.set('!r', [
      { userId: listener, isInvited: false } as RoomMemberDetail
    ])

    await makeEncryptRoom({ ...deps, suggestionsUserId: listener })(
      '!r',
      'pointer'
    )

    expect(deps.roomManagement.encryptedRooms).toEqual(['!r'])
    expect(deps.roomManagement.removed).toEqual([
      { roomId: '!r', userId: listener }
    ])
  })

  it('still removes the suggestions listener when the full member list cannot be read (#1361)', async () => {
    const deps = setup()
    deps.roomManagement.members.set('!r', [
      { userId: listener, isInvited: false } as RoomMemberDetail
    ])
    deps.roomManagement.membersUnreadable.add('!r')

    const result = await makeEncryptRoom({
      ...deps,
      suggestionsUserId: listener
    })('!r', 'pointer')

    expect(result).toEqual({ ok: true })
    expect(deps.roomManagement.encryptedRooms).toEqual(['!r'])
    expect(deps.roomManagement.removed).toEqual([
      { roomId: '!r', userId: listener }
    ])
    expect(deps.analytics.events).toEqual([
      { name: 'room_encryption_enabled', roomId: '!r', input: 'pointer' }
    ])
  })

  it('removes nobody when the listener is not in the room', async () => {
    const deps = setup()

    await makeEncryptRoom({ ...deps, suggestionsUserId: listener })(
      '!r',
      'pointer'
    )

    expect(deps.roomManagement.removed).toEqual([])
  })

  it('tracks a refusal', async () => {
    const deps = setup()
    deps.roomManagement.failWith('forbidden')

    const result = await makeEncryptRoom(deps)('!r', 'pointer')

    expect(result).toEqual({ ok: false, error: 'forbidden' })
    expect(deps.analytics.events.at(-1)).toEqual({
      name: 'room_encryption_failed',
      roomId: '!r',
      errorCode: 'forbidden'
    })
  })
})

// #1361, decision of Clément (2026-11-28): by default, a failed or timed-out
// /members gives the members already known, as before the branch, so that the
// screens that read the members (room info, mentions, calls, search,
// profile…) never go empty; `strict` (the Members tab alone) rejects, so that
// the tab says it could not load and offers « Retry ».
describe('fetchMembers when the full member list cannot be read (#1361)', () => {
  const bob = { userId: '@bob:t', isInvited: false } as RoomMemberDetail

  it('gives the members already known by default', async () => {
    const { roomManagement } = setup()
    roomManagement.members.set('!r', [bob])
    roomManagement.membersUnreadable.add('!r')

    const members = await makeFetchMembers({ roomManagement })('!r')

    expect(members.map(member => member.userId)).toEqual(['@bob:t'])
  })

  it('rejects when strict, for the Members tab to say so', async () => {
    const { roomManagement } = setup()
    roomManagement.members.set('!r', [bob])
    roomManagement.membersUnreadable.add('!r')

    await expect(
      makeFetchMembers({ roomManagement })('!r', { strict: true })
    ).rejects.toThrow()
  })

  it('gives every member when strict and the list can be read', async () => {
    const { roomManagement } = setup()
    roomManagement.members.set('!r', [bob])

    const members = await makeFetchMembers({ roomManagement })('!r', {
      strict: true
    })

    expect(members.map(member => member.userId)).toEqual(['@bob:t'])
  })
})

describe('openMyNotes', () => {
  const options = { name: 'My notes', avatarUrl: 'mxc://t/me' }

  it('opens the notes room with the name and the avatar given, and tracks the input', async () => {
    const deps = setup()

    const result = await makeOpenMyNotes(deps)(options, 'pointer')

    expect(result).toEqual({ ok: true, roomId: '!notes1' })
    expect(deps.roomManagement.notesRequests).toEqual([options])
    expect(deps.analytics.events).toEqual([
      { name: 'notes_room_opened', input: 'pointer' }
    ])
  })

  it('opens the same room the second time', async () => {
    const deps = setup()
    const open = makeOpenMyNotes(deps)

    const first = await open(options, 'pointer')
    const second = await open(options, 'keyboard')

    expect(second).toEqual(first)
  })

  it('says why and tracks the failure when the room cannot be made', async () => {
    const deps = setup()
    deps.roomManagement.failWith('request_failed')

    const result = await makeOpenMyNotes(deps)(options, 'pointer')

    expect(result).toEqual({ ok: false, error: 'request_failed' })
    expect(deps.analytics.events).toEqual([
      { name: 'notes_room_open_failed', errorCode: 'request_failed' }
    ])
  })
})
