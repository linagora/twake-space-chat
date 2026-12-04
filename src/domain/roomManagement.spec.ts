import {
  isOnOtherServer,
  assignableRoles,
  canChangeRole,
  canManageMember,
  canSetReadOnly,
  canTakeOwnership,
  computeRole,
  givenRoles,
  permissionRoleOf,
  hasStaffRole,
  isRoomOwner,
  HANDED_OVER_OWNER_LEVEL,
  isValidSlug,
  levelOfRole,
  NO_PERMISSIONS,
  ownershipAction,
  suggestSlug,
  parseMatrixUserId,
  publicPagePath,
  type RoomMemberDetail
} from './roomManagement'

describe('parseMatrixUserId', () => {
  it('reads a Matrix id typed by hand, port included', () => {
    expect(parseMatrixUserId(' @bob:twake.app ')).toBe('@bob:twake.app')
    expect(parseMatrixUserId('@bob:localhost:8448')).toBe('@bob:localhost:8448')
  })

  it('refuses a name, an e-mail or an id without server', () => {
    expect(parseMatrixUserId('bob')).toBe(null)
    expect(parseMatrixUserId('bob@twake.app')).toBe(null)
    expect(parseMatrixUserId('@bob')).toBe(null)
  })

  it('refuses what the Matrix grammar does not allow', () => {
    expect(parseMatrixUserId('@мой:twake.app')).toBe(null)
    expect(parseMatrixUserId('@bob:twake_app.com')).toBe(null)
    expect(parseMatrixUserId('@bob:twake.app:port')).toBe(null)
    expect(parseMatrixUserId('@bob:[::1]:8448')).toBe('@bob:[::1]:8448')
    expect(parseMatrixUserId('@bot_alice.x=1/2+3:t')).toBe(
      '@bot_alice.x=1/2+3:t'
    )
  })
})

describe('computeRole', () => {
  it('names the levels the way clients show them', () => {
    expect(computeRole(100)).toBe('admin')
    expect(computeRole(50)).toBe('moderator')
    expect(computeRole(0)).toBe('member')
  })

  it('shows the owner handed over (80, the admin of Flutter) as admin, 79 still a moderator', () => {
    expect(computeRole(80)).toBe('admin')
    expect(computeRole(79)).toBe('moderator')
    expect(computeRole(51)).toBe('moderator')
  })
})

describe('isRoomOwner', () => {
  const permissions = {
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
    canAddChildren: true,
    ownPowerLevel: 100,
    canMentionEveryone: true,
    isManagedBySpace: false,
    canTransferOwnership: false,
    canAddOwner: false,
    canSetListing: false
  }

  it('is the member at the top level who may invite', () => {
    expect(isRoomOwner(permissions)).toBe(true)
    expect(isRoomOwner({ ...permissions, ownPowerLevel: 50 })).toBe(false)
    expect(isRoomOwner({ ...permissions, canInvite: false })).toBe(false)
  })
})

describe('canManageMember', () => {
  const member = (powerLevel: number): RoomMemberDetail => ({
    userId: '@bob:t',
    name: 'Bob',
    avatarUrl: null,
    powerLevel,
    role: computeRole(powerLevel),
    isInvited: false,
    isBot: false,
    isReadOnly: false,
    isCreator: false,
    isOwner: false
  })
  const moderator = { ...NO_PERMISSIONS, canRemove: true, ownPowerLevel: 50 }

  it('is a member of a lower level, never oneself', () => {
    expect(canManageMember(member(0), moderator, false)).toBe(true)
    expect(canManageMember(member(0), moderator, true)).toBe(false)
  })

  it('refuses the same level, a higher one and a user who cannot remove', () => {
    expect(canManageMember(member(50), moderator, false)).toBe(false)
    expect(canManageMember(member(100), moderator, false)).toBe(false)
    expect(canManageMember(member(0), NO_PERMISSIONS, false)).toBe(false)
  })
})

describe('canChangeRole', () => {
  const member: RoomMemberDetail = {
    userId: '@bob:t',
    name: 'Bob',
    avatarUrl: null,
    powerLevel: 0,
    role: 'member',
    isInvited: false,
    isBot: false,
    isReadOnly: false,
    isCreator: false,
    isOwner: false
  }
  const admin = { ...NO_PERMISSIONS, canSetLevels: true, ownPowerLevel: 100 }

  it('is offered without the right to remove, in a room managed by a space', () => {
    const managed = { ...admin, canRemove: false, isManagedBySpace: true }
    expect(canChangeRole(member, managed, false)).toBe(true)
    expect(assignableRoles(member, managed, false)).toEqual([
      'admin',
      'moderator'
    ])
  })

  it('is offered in a broadcast room', () => {
    expect(canChangeRole(member, { ...admin, readOnlyLevel: 49 }, false)).toBe(
      true
    )
  })

  it('is refused on oneself, a creator, an invitee, an equal level or without the right', () => {
    expect(canChangeRole(member, admin, true)).toBe(false)
    expect(
      canChangeRole({ ...member, isCreator: true, isOwner: true }, admin, false)
    ).toBe(false)
    expect(canChangeRole({ ...member, isInvited: true }, admin, false)).toBe(
      false
    )
    expect(
      canChangeRole({ ...member, powerLevel: 100, role: 'admin' }, admin, false)
    ).toBe(false)
    expect(canChangeRole(member, NO_PERMISSIONS, false)).toBe(false)
  })

  it('is offered above a creator-level user, never a level above the own one', () => {
    const creator = { ...admin, ownPowerLevel: Infinity }
    expect(
      canChangeRole(
        { ...member, powerLevel: 100, role: 'admin' },
        creator,
        false
      )
    ).toBe(true)
    const moderator = { ...admin, ownPowerLevel: 50 }
    expect(assignableRoles(member, moderator, false)).toEqual(['moderator'])
  })
})

describe('canSetReadOnly', () => {
  const member: RoomMemberDetail = {
    userId: '@bob:t',
    name: 'Bob',
    avatarUrl: null,
    powerLevel: 0,
    role: 'member',
    isInvited: false,
    isBot: false,
    isReadOnly: false,
    isCreator: false,
    isOwner: false
  }
  const admin = { ...NO_PERMISSIONS, canSetLevels: true, ownPowerLevel: 100 }

  it('is offered in a room where members post', () => {
    expect(canSetReadOnly(member, admin, false)).toBe(true)
  })

  it('is not offered in a broadcast room, where members cannot post anyway', () => {
    expect(canSetReadOnly(member, { ...admin, readOnlyLevel: 49 }, false)).toBe(
      false
    )
  })
})

describe('the address of a Broadcast (D90)', () => {
  it('is made of its name, without accents nor signs', () => {
    expect(suggestSlug('Le Figaro !')).toBe('le-figaro')
    expect(suggestSlug('  Été à Paris  ')).toBe('ete-a-paris')
    expect(suggestSlug('!!!')).toBe('')
  })

  it('takes lowercase letters, digits and inner dashes only', () => {
    expect(isValidSlug('le-figaro-2')).toBe(true)
    expect(isValidSlug('')).toBe(false)
    expect(isValidSlug('-figaro')).toBe(false)
    expect(isValidSlug('Figaro')).toBe(false)
    expect(isValidSlug('a/b')).toBe(false)
    expect(isValidSlug('a'.repeat(65))).toBe(false)
  })
})

describe('the public page of a room (D112)', () => {
  const room = {
    id: '!abc:twake.app',
    name: 'News',
    kind: 'broadcast' as const,
    isSpace: false,
    postPowerLevel: 50,
    parentSpaceIds: [],
    isWorldReadable: true,
    isOpenToAll: true,
    hasPublicPage: true
  }

  it('is at its address, or at its id without one', () => {
    expect(publicPagePath({ ...room, alias: '#news:twake.app' })).toBe(
      '/b/news'
    )
    expect(publicPagePath(room)).toBe('/b/!abc%3Atwake.app')
  })

  it('is none without the switch of its owner, even for a world-readable room (D178)', () => {
    expect(publicPagePath({ ...room, hasPublicPage: undefined })).toBeNull()
    expect(publicPagePath({ ...room, hasPublicPage: false })).toBeNull()
  })

  it('is none for a history kept to members, an encrypted room or a space', () => {
    expect(publicPagePath({ ...room, isWorldReadable: false })).toBeNull()
    // A public channel that is only joined has no page (ToM-Server#27)
    expect(
      publicPagePath({ ...room, isWorldReadable: false, isOpenToAll: true })
    ).toBeNull()
    expect(publicPagePath({ ...room, kind: 'direct' })).toBeNull()
    expect(publicPagePath({ ...room, isEncrypted: true })).toBeNull()
    expect(publicPagePath({ ...room, isSpace: true })).toBeNull()
  })

  it('is none for a room on invitation, even one anyone may read (D388)', () => {
    expect(publicPagePath({ ...room, isOpenToAll: false })).toBeNull()
    expect(publicPagePath({ ...room, isOpenToAll: undefined })).toBeNull()
  })
})

describe('the roles of the Permissions view', () => {
  const posting = { ownPowerLevel: 100, readOnlyLevel: -1, defaultLevel: 0 }
  const broadcast = { ownPowerLevel: 100, readOnlyLevel: 49, defaultLevel: 0 }
  const member = (isReadOnly: boolean): RoomMemberDetail => ({
    userId: '@a:x',
    name: 'A',
    avatarUrl: null,
    powerLevel: isReadOnly ? -1 : 0,
    role: 'member',
    isInvited: false,
    isBot: false,
    isReadOnly,
    isCreator: false,
    isOwner: false
  })

  it('shows a member below the level that posts as read only', () => {
    expect(permissionRoleOf(member(true), posting)).toBe('readOnly')
    expect(permissionRoleOf(member(false), posting)).toBe('member')
  })

  it('shows a member of a Broadcast, who cannot post, as read only, not Member', () => {
    // In a Broadcast the default level (0) is below the one that posts (50)
    expect(permissionRoleOf(member(true), broadcast)).toBe('readOnly')
    expect(
      permissionRoleOf({ ...member(true), powerLevel: 0 }, broadcast)
    ).toBe('readOnly')
  })

  it('never shows a moderator of a Broadcast as read only', () => {
    expect(
      permissionRoleOf(
        { ...member(false), role: 'moderator', powerLevel: 50 },
        broadcast
      )
    ).toBe('moderator')
  })

  it('lists Owners, Admins and Moderators only in Assign roles', () => {
    expect(hasStaffRole(member(false))).toBe(false)
    expect(hasStaffRole(member(true))).toBe(false)
    expect(hasStaffRole({ ...member(false), role: 'moderator' })).toBe(true)
    expect(hasStaffRole({ ...member(false), role: 'admin' })).toBe(true)
    expect(
      hasStaffRole({ ...member(false), isCreator: true, isOwner: true })
    ).toBe(true)
  })

  it('offers read only only where members post', () => {
    expect(givenRoles(posting)).toContain('readOnly')
    expect(givenRoles(broadcast)).not.toContain('readOnly')
  })

  it('never offers a role above the level of the user', () => {
    expect(givenRoles({ ...posting, ownPowerLevel: 50 })).toEqual([
      'moderator',
      'member',
      'readOnly'
    ])
  })
})

describe('ownershipAction (D95, D346)', () => {
  const owner = { ...NO_PERMISSIONS, canSetLevels: true, ownPowerLevel: 100 }
  const below12 = { ...owner, canTransferOwnership: true }
  // A creator of a room v12 sits above every level
  const v12 = { ...owner, ownPowerLevel: Infinity, canAddOwner: true }
  const member = (
    powerLevel: number,
    more: Partial<RoomMemberDetail> = {}
  ): RoomMemberDetail => ({
    userId: '@bob:t',
    name: 'Bob',
    avatarUrl: null,
    powerLevel,
    role: computeRole(powerLevel),
    isInvited: false,
    isBot: false,
    isReadOnly: false,
    isCreator: false,
    isOwner: false,
    ...more
  })

  it('hands the room over below v12, adds an owner from v12, else nothing', () => {
    expect(ownershipAction(below12)).toBe('transfer')
    expect(ownershipAction(v12)).toBe('addOwner')
    expect(ownershipAction(owner)).toBe(null)
    expect(ownershipAction(NO_PERMISSIONS)).toBe(null)
  })

  it('hands it to another joined member', () => {
    expect(canTakeOwnership(member(50), below12, false)).toBe(true)
    expect(canTakeOwnership(member(50), below12, true)).toBe(false)
    expect(
      canTakeOwnership(member(0, { isInvited: true }), below12, false)
    ).toBe(false)
  })

  it('hands the room back to the former owner, now at 80 (D95, D680)', () => {
    expect(canTakeOwnership(member(80), below12, false)).toBe(true)
  })

  it('adds as owner a member who is not one yet', () => {
    expect(canTakeOwnership(member(50), v12, false)).toBe(true)
    expect(canTakeOwnership(member(100), v12, false)).toBe(false)
    expect(
      canTakeOwnership(
        member(Infinity, { isCreator: true, isOwner: true }),
        v12,
        false
      )
    ).toBe(false)
    expect(canTakeOwnership(member(0), v12, true)).toBe(false)
  })
})

describe('isOnOtherServer', () => {
  it('tells apart the server part of two Matrix ids', () => {
    expect(isOnOtherServer('@a:linagora.com', '@b:linagora.com')).toBe(false)
    expect(isOnOtherServer('@a:matrix.org', '@b:linagora.com')).toBe(true)
  })

  it('keeps the port in the server part', () => {
    expect(isOnOtherServer('@a:host:8448', '@b:host')).toBe(true)
  })

  it('takes an unknown inviter for someone of another server', () => {
    expect(isOnOtherServer(null, '@b:linagora.com')).toBe(true)
  })
})

describe('« Add admin » keeps the owner above the admin (#1206, D680)', () => {
  const owner = { ...NO_PERMISSIONS, canSetLevels: true, ownPowerLevel: 100 }
  const newAdmin: RoomMemberDetail = {
    userId: '@dan:x',
    name: 'Dan',
    avatarUrl: null,
    powerLevel: levelOfRole('admin'),
    role: computeRole(levelOfRole('admin')),
    isInvited: false,
    isBot: false,
    isReadOnly: false,
    isCreator: false,
    isOwner: false
  }

  it('gives an admin 80, the level of the owner handed over', () => {
    expect(levelOfRole('admin')).toBe(HANDED_OVER_OWNER_LEVEL)
    expect(levelOfRole('admin')).toBe(80)
  })

  it('still reads the new admin as Admin', () => {
    expect(newAdmin.role).toBe('admin')
  })

  it('lets the owner at 100 demote the new admin', () => {
    expect(canChangeRole(newAdmin, owner, false)).toBe(true)
    expect(assignableRoles(newAdmin, owner, false)).toEqual([
      'moderator',
      'member'
    ])
  })
})
