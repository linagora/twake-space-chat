import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'

import {
  makeAnswerInvite,
  makeBanMember,
  makeReportRoom,
  makeSetMemberReadOnly,
  makeCreateRoom,
  makeForgetRoom,
  makeInviteMember,
  makeSaveRoomAvatar,
  makeSaveRoomSettings,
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
        input: 'pointer'
      }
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

describe('answerInvite', () => {
  it('accepts an invitation, which leaves the list', async () => {
    const deps = setup()
    deps.roomManagement.invites = [
      {
        roomId: '!r',
        name: 'R',
        inviterName: 'Bob',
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
    expect(avatar).toEqual({ ok: false, error: 'not_an_image' })
  })
})

describe('moderation', () => {
  it('bans with a trimmed reason, none when blank', async () => {
    const deps = setup()

    await makeBanMember(deps)('!r', '@bob:t', '  spam ', 'pointer')
    await makeBanMember(deps)('!r', '@eve:t', ' ', 'pointer')

    expect(deps.roomManagement.banned).toEqual([
      { roomId: '!r', userId: '@bob:t', reason: 'spam' },
      { roomId: '!r', userId: '@eve:t', reason: null }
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
