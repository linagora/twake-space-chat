import { EventType, type Room } from 'matrix-js-sdk'

import { CALL_MEMBER_TYPE } from '@/domain/extensions'
import { NO_ACTION_LEVELS, NO_PERMISSIONS } from '@/domain/roomManagement'

import {
  creatorsOf,
  ownersOf,
  readActionLevels,
  readPermissions
} from './roomPermissions'
import { joined, makeStateRoom, ME, type StateSpec } from './testing'

const OTHER = '@other:twake.app'
const BRIDGE_ALIAS = '#twake-space-0f3a:twake.app'

/** The account itself is in the room, as the sync tells it. */
const joinedBy = (room: Room): Room => {
  room.updateMyMembership('join')
  return room
}

const create = (content: object = {}, sender = ME): StateSpec => ({
  type: EventType.RoomCreate,
  content,
  sender
})
const levels = (content: object): StateSpec => ({
  type: EventType.RoomPowerLevels,
  content
})
const state = (type: string, content: object): StateSpec => ({
  type,
  content
})

/** `ME` is the owner (100) of a room v10; others are at 0 unless said. */
const ownerRoom = (
  extra: StateSpec[] = [],
  powerLevels: object = {},
  createContent: object = { room_version: '10' }
): Room =>
  joinedBy(
    makeStateRoom([
      create(createContent),
      levels({ users: { [ME]: 100 }, ...powerLevels }),
      ...joined(ME, OTHER),
      ...extra
    ])
  )

const memberRoom = (): Room =>
  joinedBy(
    makeStateRoom([
      create({ room_version: '10' }, OTHER),
      levels({ users: { [OTHER]: 100 } }),
      ...joined(ME, OTHER)
    ])
  )

describe('readPermissions', () => {
  it('grants nothing without a room', () => {
    expect(readPermissions(null, ME)).toEqual(NO_PERMISSIONS)
  })

  it('gives the owner of a room every right over it', () => {
    expect(readPermissions(ownerRoom(), ME)).toEqual({
      canInvite: true,
      canRemove: true,
      canBan: true,
      canSetLevels: true,
      canRedact: true,
      readOnlyLevel: -1,
      defaultLevel: 0,
      canEditSettings: true,
      canEncrypt: true,
      canSetJoinRules: true,
      canSetListing: true,
      canAddChildren: false,
      ownPowerLevel: 100,
      canMentionEveryone: true,
      isManagedBySpace: false,
      canTransferOwnership: true,
      canAddOwner: false
    })
  })

  it('refuses a plain member what moderators keep', () => {
    expect(readPermissions(memberRoom(), ME)).toMatchObject({
      canRemove: false,
      canBan: false,
      canSetLevels: false,
      canRedact: false,
      canEditSettings: false,
      canEncrypt: false,
      canSetJoinRules: false,
      canSetListing: false,
      canMentionEveryone: false,
      ownPowerLevel: 0,
      canTransferOwnership: false,
      canAddOwner: false
    })
  })

  it('reads the levels of the room for the read-only and default levels', () => {
    const room = ownerRoom([], { events_default: 50, users_default: 10 })

    expect(readPermissions(room, ME)).toMatchObject({
      readOnlyLevel: 49,
      defaultLevel: 10
    })
  })

  it('offers invitations to a read-only member, who cannot post', () => {
    const room = joinedBy(
      makeStateRoom([
        create({ room_version: '10' }, OTHER),
        levels({ users: { [OTHER]: 100 }, events_default: 50 }),
        ...joined(ME, OTHER)
      ])
    )

    expect(readPermissions(room, ME)).toMatchObject({
      ownPowerLevel: 0,
      readOnlyLevel: 49,
      canInvite: true
    })
  })

  it.each(['public', 'invite', 'knock', 'restricted'])(
    'a read-only member of a room with join rule %s is offered invitations',
    joinRule => {
      const room = joinedBy(
        makeStateRoom([
          create({ room_version: '10' }, OTHER),
          levels({ users: { [OTHER]: 100 }, events_default: 50 }),
          state(EventType.RoomJoinRules, { join_rule: joinRule }),
          ...joined(ME, OTHER)
        ])
      )

      expect(readPermissions(room, ME).canInvite).toBe(true)
    }
  )

  it('hides invitations from a member whose level is below the one to invite', () => {
    const room = joinedBy(
      makeStateRoom([
        create({ room_version: '10' }, OTHER),
        levels({ users: { [OTHER]: 100 }, events_default: 50, invite: 50 }),
        ...joined(ME, OTHER)
      ])
    )

    expect(readPermissions(room, ME).canInvite).toBe(false)
  })

  it('keeps invitations hidden in a public room managed by a space bridge', () => {
    const room = joinedBy(
      makeStateRoom([
        create({ room_version: '10' }, OTHER),
        levels({ users: { [OTHER]: 100 }, events_default: 50 }),
        state(EventType.RoomJoinRules, { join_rule: 'public' }),
        state(EventType.RoomCanonicalAlias, { alias: BRIDGE_ALIAS }),
        ...joined(ME, OTHER)
      ])
    )

    expect(readPermissions(room, ME).canInvite).toBe(false)
  })

  it('keeps invitations for a moderator who posts in a room with posting restricted', () => {
    const room = joinedBy(
      makeStateRoom([
        create({ room_version: '10' }, OTHER),
        levels({ users: { [OTHER]: 100, [ME]: 50 }, events_default: 50 }),
        ...joined(ME, OTHER)
      ])
    )

    expect(readPermissions(room, ME).canInvite).toBe(true)
  })

  it.each([49, 50])(
    'at level %i of a room that posts from 50, invitations are offered',
    own => {
      const room = joinedBy(
        makeStateRoom([
          create({ room_version: '10' }, OTHER),
          levels({ users: { [OTHER]: 100, [ME]: own }, events_default: 50 }),
          ...joined(ME, OTHER)
        ])
      )

      expect(readPermissions(room, ME).canInvite).toBe(true)
    }
  )

  it('keeps the card of a space offered to an ordinary member, though nobody posts there', () => {
    const space = joinedBy(
      makeStateRoom([
        create({ room_version: '10', type: 'm.space' }, OTHER),
        levels({ users: { [OTHER]: 100 }, events_default: 100, invite: 0 }),
        ...joined(ME, OTHER)
      ])
    )

    expect(readPermissions(space, ME)).toMatchObject({
      ownPowerLevel: 0,
      canInvite: true
    })
  })

  it('keeps invitations for an ordinary member of an ordinary room', () => {
    const room = joinedBy(
      makeStateRoom([
        create({ room_version: '10' }, OTHER),
        levels({ users: { [OTHER]: 100 }, events_default: 0 }),
        ...joined(ME, OTHER)
      ])
    )

    expect(readPermissions(room, ME)).toMatchObject({
      ownPowerLevel: 0,
      canInvite: true
    })
  })

  it('lets a moderator remove, ban and redact but not set levels', () => {
    const room = joinedBy(
      makeStateRoom([
        create({ room_version: '10' }, OTHER),
        levels({
          users: { [OTHER]: 100, [ME]: 50 },
          events: { [EventType.RoomPowerLevels]: 100 }
        }),
        ...joined(ME, OTHER)
      ])
    )

    expect(readPermissions(room, ME)).toMatchObject({
      canRemove: true,
      canBan: true,
      canRedact: true,
      canSetLevels: false,
      ownPowerLevel: 50,
      canTransferOwnership: false
    })
  })

  it('leaves a room of the bridge of Twake Space to the bridge', () => {
    const room = ownerRoom([
      state(EventType.RoomCanonicalAlias, { alias: BRIDGE_ALIAS })
    ])

    expect(readPermissions(room, ME)).toMatchObject({
      isManagedBySpace: true,
      canInvite: false,
      canRemove: false,
      canBan: false,
      canTransferOwnership: false,
      canAddOwner: false
    })
  })

  it('does not let a sole owner of a room v12 transfer: it adds one more', () => {
    const room = ownerRoom([], {}, { room_version: '12' })

    expect(readPermissions(room, ME)).toMatchObject({
      canTransferOwnership: false,
      canAddOwner: true
    })
  })

  it('knows the hydra rooms as creators rooms too', () => {
    const room = ownerRoom([], {}, { room_version: 'org.matrix.hydra.11' })

    expect(readPermissions(room, ME).canAddOwner).toBe(true)
  })

  it('offers a transfer to a sole owner only', () => {
    const shared = ownerRoom([], { users: { [ME]: 100, [OTHER]: 100 } })

    expect(readPermissions(shared, ME).canTransferOwnership).toBe(false)
    expect(readPermissions(ownerRoom(), ME).canTransferOwnership).toBe(true)
  })

  it('does not count an owner who left', () => {
    const room = makeStateRoom([
      create({ room_version: '10' }),
      levels({ users: { [ME]: 100, [OTHER]: 100 } }),
      ...joined(ME),
      {
        type: EventType.RoomMember,
        stateKey: OTHER,
        content: { membership: 'leave' },
        sender: OTHER
      }
    ])

    expect(readPermissions(room, ME).canTransferOwnership).toBe(true)
  })

  it('lets the owner of a space add channels, and keeps encryption off it', () => {
    const room = ownerRoom([], {}, { room_version: '10', type: 'm.space' })

    expect(readPermissions(room, ME)).toMatchObject({
      canAddChildren: true,
      canEncrypt: false
    })
  })

  it('never encrypts a public room nor one anyone can read (D187, D203)', () => {
    const publicRoom = ownerRoom([
      state(EventType.RoomJoinRules, { join_rule: 'public' })
    ])
    const readable = ownerRoom([
      state(EventType.RoomHistoryVisibility, {
        history_visibility: 'world_readable'
      })
    ])
    const invite = ownerRoom([
      state(EventType.RoomJoinRules, { join_rule: 'invite' })
    ])

    expect(readPermissions(publicRoom, ME).canEncrypt).toBe(false)
    expect(readPermissions(readable, ME).canEncrypt).toBe(false)
    expect(readPermissions(invite, ME).canEncrypt).toBe(true)
  })

  it('refuses the encryption to who may not send it', () => {
    const room = ownerRoom([], {
      events: { [EventType.RoomEncryption]: 101 }
    })

    expect(readPermissions(room, ME).canEncrypt).toBe(false)
  })

  it('reads the right to mention everyone from the room levels', () => {
    const room = ownerRoom([], { notifications: { room: 101 } })

    expect(readPermissions(room, ME).canMentionEveryone).toBe(false)
  })
})

describe('creatorsOf', () => {
  it('has none before room v12', () => {
    expect(creatorsOf(ownerRoom())).toEqual(new Set())
  })

  it('names the sender of the creation and the additional creators from v12', () => {
    const room = makeStateRoom([
      create(
        {
          room_version: '12',
          additional_creators: [OTHER, 42, '@third:twake.app']
        },
        ME
      )
    ])

    expect(creatorsOf(room)).toEqual(new Set([ME, OTHER, '@third:twake.app']))
  })

  it('names the sender alone when no additional creators are listed', () => {
    const room = makeStateRoom([
      create({ room_version: '12', additional_creators: 'nobody' })
    ])

    expect(creatorsOf(room)).toEqual(new Set([ME]))
  })

  it('has none in a room without creation event', () => {
    expect(creatorsOf(makeStateRoom([]))).toEqual(new Set())
  })

  it('reads a room without version as the first one', () => {
    const room = makeStateRoom([create({ additional_creators: [OTHER] })])

    expect(creatorsOf(room)).toEqual(new Set())
  })
})

describe('readActionLevels', () => {
  it('has none without a room', () => {
    expect(readActionLevels(null)).toEqual(NO_ACTION_LEVELS)
  })

  it('reads the Matrix defaults of a room that sets none', () => {
    expect(readActionLevels(makeStateRoom([create()]))).toEqual({
      removeMember: 50,
      deleteMessages: 50,
      pinMessage: 50,
      startCall: 50,
      changeName: 50,
      changeDescription: 50,
      changeAvatar: 50,
      changeHistory: 50,
      assignRoles: 50
    })
  })

  it('reads the level of each action, the state default for the rest', () => {
    const room = ownerRoom([], {
      kick: 20,
      redact: 30,
      state_default: 60,
      events: {
        [EventType.RoomPinnedEvents]: 10,
        [CALL_MEMBER_TYPE]: 0,
        [EventType.RoomName]: 70,
        [EventType.RoomTopic]: 71,
        [EventType.RoomAvatar]: 72,
        [EventType.RoomHistoryVisibility]: 73,
        [EventType.RoomPowerLevels]: 100
      }
    })

    expect(readActionLevels(room)).toEqual({
      removeMember: 20,
      deleteMessages: 30,
      pinMessage: 10,
      startCall: 0,
      changeName: 70,
      changeDescription: 71,
      changeAvatar: 72,
      changeHistory: 73,
      assignRoles: 100
    })
    expect(
      readActionLevels(ownerRoom([], { state_default: 60 })).changeName
    ).toBe(60)
  })

  it('ignores a level that is not a number', () => {
    const room = ownerRoom([], {
      kick: 'high',
      events: { [EventType.RoomName]: 'high' }
    })

    expect(readActionLevels(room)).toMatchObject({
      removeMember: 50,
      changeName: 50
    })
  })
})

describe('ownersOf', () => {
  describe('before room v12', () => {
    const v10 = (users: object, ...members: StateSpec[]): Room =>
      makeStateRoom([
        create({ room_version: '10' }),
        levels({ users }),
        ...members
      ])
    const left = (id: string): StateSpec => ({
      type: EventType.RoomMember,
      stateKey: id,
      content: { membership: 'leave' },
      sender: id
    })
    const invited = (id: string): StateSpec => ({
      type: EventType.RoomMember,
      stateKey: id,
      content: { membership: 'invite' },
      sender: ME
    })

    it('names the sole joined member at 100 as the owner', () => {
      expect(ownersOf(ownerRoom())).toEqual(new Set([ME]))
    })

    it('names nobody when two members are at 100', () => {
      const room = v10({ [ME]: 100, [OTHER]: 100 }, ...joined(ME, OTHER))

      expect(ownersOf(room)).toEqual(new Set())
    })

    it('names nobody when no member is at 100', () => {
      const room = v10({ [ME]: 50 }, ...joined(ME, OTHER))

      expect(ownersOf(room)).toEqual(new Set())
    })

    it('ignores a member who left at 100', () => {
      const room = v10({ [ME]: 100, [OTHER]: 100 }, ...joined(ME), left(OTHER))

      expect(ownersOf(room)).toEqual(new Set([ME]))
    })

    it('ignores a member only invited at 100', () => {
      const room = v10(
        { [ME]: 100, [OTHER]: 100 },
        ...joined(ME),
        invited(OTHER)
      )

      expect(ownersOf(room)).toEqual(new Set([ME]))
    })

    it('names nobody when the only one at 100 has left', () => {
      const room = v10({ [OTHER]: 100 }, ...joined(ME), left(OTHER))

      expect(ownersOf(room)).toEqual(new Set())
    })
  })

  it('names the creators of a room v12, whatever their level', () => {
    const room = makeStateRoom([
      create({ room_version: '12', additional_creators: [OTHER] }, ME)
    ])

    expect(ownersOf(room)).toEqual(new Set([ME, OTHER]))
  })

  it('names nobody in a room without creation event', () => {
    expect(ownersOf(makeStateRoom([]))).toEqual(new Set())
  })
})

describe('readPermissions, the directory listing', () => {
  const alias = EventType.RoomCanonicalAlias

  // Synapse lets a user list the room only at the level of its canonical alias
  it('is refused to a user below the level of the canonical alias', () => {
    const room = ownerRoom([], {
      users: { [ME]: 80 },
      events: { [alias]: 100 }
    })

    expect(readPermissions(room, ME)).toMatchObject({
      canSetJoinRules: true,
      canSetListing: false
    })
  })

  it('is given to a user at the level of the canonical alias', () => {
    const room = ownerRoom([], {
      users: { [ME]: 80 },
      events: { [alias]: 80 }
    })

    expect(readPermissions(room, ME).canSetListing).toBe(true)
  })

  it('reads the state default for a canonical alias with no level of its own', () => {
    const room = ownerRoom([], { users: { [ME]: 50 }, state_default: 100 })

    expect(readPermissions(room, ME).canSetListing).toBe(false)
  })
})
