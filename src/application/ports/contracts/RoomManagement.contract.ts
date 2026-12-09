// One suite of behaviours for `RoomManagement`, run against the in-memory fake
// (`npm test`) and against the Matrix adapter on Synapse (`npm run
// test:integration`). A bug from a gap between the two adds a case here.
import { type RoomManagement } from '@/application/ports/RoomManagement'
import { type NewRoom, type RoomMemberDetail } from '@/domain/roomManagement'

export interface RoomManagementSubject {
  /** The port of the user under test. */
  port: RoomManagement
  /** The user of the port. */
  userId: string
  /** A second account of the homeserver, which acts only through the hooks. */
  otherUserId: string
  /** A Matrix id that no account holds. */
  unknownUserId: string
  /** The second user accepts the invitation to the room. */
  otherJoins(roomId: string): Promise<void>
  /**
   * The user changes `users_default` and `events_default` of the room from
   * another client, as a room made elsewhere has them (the port never does).
   */
  setDefaultLevels(
    roomId: string,
    levels: { usersDefault: number; eventsDefault: number }
  ): Promise<void>
  /**
   * A space made by the second user, which the user joined without any right
   * to add rooms to it (`canAddChildren` false). Returns its id.
   */
  otherSpace(): Promise<string>
  /**
   * The room is listed in the space by its `m.space.child` alone, written
   * from outside the port, as another client does (the room declares no
   * `m.space.parent`). The user owns the space.
   */
  linkChildOnly(spaceId: string, roomId: string): Promise<void>
  /**
   * Polls until the client of the user has synced the `m.space.child` of the
   * room in the space: `moveRoomToSpace` reads its old links there, not from
   * the server. The fake answers at once.
   */
  seenListed(spaceId: string, roomId: string): Promise<void>
  /**
   * The RAW `m.room.join_rules` of the room, asked of the server: the rule
   * (`restricted`, `invite`, `knock`, `public`) and the ids of the spaces its
   * `allow` list names with `m.room_membership` (none for another rule).
   */
  joinRulesOf(
    roomId: string
  ): Promise<{ joinRule: string; allowedSpaces: string[] }>
  /**
   * Polls until `read` gives a value: the real client learns by its sync, the
   * fake answers at once.
   */
  settle<T>(read: () => Promise<T | null | undefined | false>): Promise<T>
}

const GROUP: NewRoom = {
  name: 'Contract',
  topic: '',
  kind: 'discussion',
  parentSpaceId: null
}

export function describeRoomManagementContract(
  make: () => Promise<RoomManagementSubject>
): void {
  let subject: RoomManagementSubject
  let port: RoomManagement

  beforeEach(async () => {
    subject = await make()
    port = subject.port
  })

  async function makeRoom(room: Partial<NewRoom> = {}): Promise<string> {
    const created = await port.saveRoom({ ...GROUP, ...room })
    if (!created.ok) throw new Error(created.error)
    return created.roomId
  }

  /** A room with the second user in it. */
  async function makeRoomWithOther(): Promise<string> {
    const roomId = await makeRoom()
    expect(await port.saveMemberInvite(roomId, subject.otherUserId)).toEqual({
      ok: true
    })
    await subject.otherJoins(roomId)
    await subject.settle(async () =>
      (await port.fetchMembers(roomId)).find(
        member => member.userId === subject.otherUserId && !member.isInvited
      )
    )
    return roomId
  }

  const membersOf = async (roomId: string): Promise<string[]> =>
    (await port.fetchMembers(roomId)).map(member => member.userId)

  // « My notes (you) »: the room is made once, whatever the device or the click
  it('gives the same notes room on every call, never a second one', async () => {
    const options = { name: 'My notes', avatarUrl: null }

    const first = await port.saveNotesRoom(options)
    const second = await port.saveNotesRoom(options)

    expect(first.ok).toBe(true)
    expect(second).toEqual(first)
  })

  it('makes the creator an admin of the room', async () => {
    const roomId = await makeRoom()

    const members = await subject.settle(async () => {
      const found = await port.fetchMembers(roomId)
      return found.length > 0 ? found : null
    })

    expect(members).toEqual([
      expect.objectContaining({
        userId: subject.userId,
        role: 'admin',
        isInvited: false
      })
    ])
  })

  // #1361: `strict` (the Members tab) differs from the default only when the
  // full list cannot be read; when it can, both give every member.
  it('gives every member, strict or not, when the full list can be read', async () => {
    const roomId = await makeRoomWithOther()

    const strict = await port.fetchMembers(roomId, { strict: true })

    expect(strict.map(member => member.userId).sort()).toEqual(
      (await membersOf(roomId)).sort()
    )
    expect(strict.map(member => member.userId)).toEqual(
      expect.arrayContaining([subject.userId, subject.otherUserId])
    )
  })

  it('lists a channel among the rooms of its space, joined', async () => {
    const spaceId = await makeRoom({ kind: 'space' })
    const channelId = await makeRoom({ parentSpaceId: spaceId })

    const children = await subject.settle(async () => {
      const found = await port.fetchSpaceChildren(spaceId)
      return found.length > 0 ? found : null
    })

    expect(children).toEqual([
      expect.objectContaining({ roomId: channelId, isJoined: true })
    ])
  })

  it('opens the existing direct room instead of a second one (#552)', async () => {
    expect(await port.fetchDirectRoomId(subject.otherUserId)).toBeNull()

    const first = await port.saveDirectRoom(subject.otherUserId)
    if (!first.ok) throw new Error(first.error)
    // The client learns its own m.direct through the sync
    await subject.settle(
      async () =>
        (await port.fetchDirectRoomId(subject.otherUserId)) === first.roomId
    )

    expect(await port.saveDirectRoom(subject.otherUserId)).toEqual({
      ok: true,
      roomId: first.roomId
    })
  })

  // The links of a room of two to the conversation with its person (PR #1379)
  it('links the direct room to its person, as the conversation with them', async () => {
    const made = await port.saveDirectRoom(subject.otherUserId)
    if (!made.ok) throw new Error(made.error)
    await subject.otherJoins(made.roomId)

    expect(
      await subject.settle(() => port.fetchConversationOf(made.roomId))
    ).toEqual({
      peerId: subject.otherUserId,
      conversationRoomId: made.roomId,
      formerRoomIds: []
    })
  })

  it('links no named group to a person, even of two', async () => {
    const roomId = await makeRoomWithOther()

    expect(await port.fetchConversationOf(roomId)).toBeNull()
  })

  it('never makes a named group of two the conversation when it is opened', async () => {
    const roomId = await makeRoomWithOther()

    await expect(port.saveConversationAdoption(roomId)).resolves.toBeUndefined()
    expect(await port.fetchDirectRoomId(subject.otherUserId)).toBeNull()
    expect(await port.fetchConversationOf(roomId)).toBeNull()
  })

  it('makes no direct room with an account nobody holds', async () => {
    expect(await port.saveDirectRoom(subject.unknownUserId)).toEqual({
      ok: false,
      error: 'unknown_user'
    })
    expect(await port.fetchDirectRoomId(subject.unknownUserId)).toBeNull()
  })

  it('refuses to invite an account nobody holds', async () => {
    const roomId = await makeRoom()

    expect(await port.saveMemberInvite(roomId, subject.unknownUserId)).toEqual({
      ok: false,
      error: 'unknown_user'
    })
  })

  it('lists an invitee as invited, and as a member once joined', async () => {
    const roomId = await makeRoom()
    await port.saveMemberInvite(roomId, subject.otherUserId)

    const invited = await subject.settle(async () =>
      (await port.fetchMembers(roomId)).find(
        member => member.userId === subject.otherUserId
      )
    )
    expect(invited.isInvited).toBe(true)

    await subject.otherJoins(roomId)
    const joined = await subject.settle(async () =>
      (await port.fetchMembers(roomId)).find(
        member => member.userId === subject.otherUserId && !member.isInvited
      )
    )
    expect(joined.role).toBe('member')
  })

  it('says an invitee is already a member (e5d08e14)', async () => {
    const roomId = await makeRoomWithOther()

    expect(await port.saveMemberInvite(roomId, subject.otherUserId)).toEqual({
      ok: false,
      error: 'already_member'
    })
  })

  it('bans a member, who leaves the list for the banned one, and says so on an invitation', async () => {
    const roomId = await makeRoomWithOther()

    expect(await port.saveMemberBan(roomId, subject.otherUserId)).toEqual({
      ok: true
    })
    const banned = await subject.settle(async () => {
      const found = await port.fetchBannedMembers(roomId)
      return found.length > 0 ? found : null
    })

    expect(banned.map(member => member.userId)).toEqual([subject.otherUserId])
    expect(await membersOf(roomId)).not.toContain(subject.otherUserId)
    expect(await port.saveMemberInvite(roomId, subject.otherUserId)).toEqual({
      ok: false,
      error: 'banned'
    })
  })

  it('unbans a member', async () => {
    const roomId = await makeRoomWithOther()
    await port.saveMemberBan(roomId, subject.otherUserId)
    await subject.settle(
      async () => (await port.fetchBannedMembers(roomId)).length > 0
    )

    expect(await port.saveMemberUnban(roomId, subject.otherUserId)).toEqual({
      ok: true
    })

    await subject.settle(
      async () => (await port.fetchBannedMembers(roomId)).length === 0
    )
  })

  it('removes a member from the room', async () => {
    const roomId = await makeRoomWithOther()

    expect(await port.saveMemberRemoval(roomId, subject.otherUserId)).toEqual({
      ok: true
    })

    await subject.settle(
      async () => !(await membersOf(roomId)).includes(subject.otherUserId)
    )
  })

  it('gives a member a level, the highest levels first', async () => {
    const roomId = await makeRoomWithOther()

    expect(await port.saveMemberLevel(roomId, subject.otherUserId, 50)).toEqual(
      { ok: true }
    )

    const members = await subject.settle(async () => {
      const found = await port.fetchMembers(roomId)
      return found.find(member => member.userId === subject.otherUserId)
        ?.role === 'moderator'
        ? found
        : null
    })
    expect(members.map(member => member.userId)).toEqual([
      subject.userId,
      subject.otherUserId
    ])
  })

  /** A room with the second user, whose members post from `level`. */
  async function makeRoomWithDefault(level: number): Promise<string> {
    const roomId = await makeRoomWithOther()
    await subject.setDefaultLevels(roomId, {
      usersDefault: level,
      eventsDefault: level
    })
    // A level written before the sync brings the new defaults would drop them
    await subject.settle(
      async () => (await port.fetchPermissions(roomId)).defaultLevel === level
    )
    return roomId
  }

  const otherIn = async (
    roomId: string,
    role: string
  ): Promise<RoomMemberDetail> =>
    subject.settle(async () =>
      (await port.fetchMembers(roomId)).find(
        member => member.userId === subject.otherUserId && member.role === role
      )
    )

  it('sets a member back to the level of the room, who can still post', async () => {
    const roomId = await makeRoomWithDefault(10)
    await port.saveMemberLevel(roomId, subject.otherUserId, 50)
    await otherIn(roomId, 'moderator')

    expect(
      await port.saveMemberLevel(roomId, subject.otherUserId, null)
    ).toEqual({ ok: true })

    const member = await otherIn(roomId, 'member')
    expect(member.powerLevel).toBe(10)
    expect(member.isReadOnly).toBe(false)
  })

  it('keeps a member set back on the default when the room changes it', async () => {
    const roomId = await makeRoomWithDefault(10)
    await port.saveMemberLevel(roomId, subject.otherUserId, 50)
    await otherIn(roomId, 'moderator')
    await port.saveMemberLevel(roomId, subject.otherUserId, null)
    await otherIn(roomId, 'member')

    await subject.setDefaultLevels(roomId, {
      usersDefault: 20,
      eventsDefault: 20
    })

    const member = await subject.settle(async () =>
      (await port.fetchMembers(roomId)).find(
        each => each.userId === subject.otherUserId && each.powerLevel === 20
      )
    )
    expect(member.isReadOnly).toBe(false)
  })

  it('keeps a left room in the archive until it is forgotten (889b9605)', async () => {
    const roomId = await makeRoom()

    expect(await port.saveLeave(roomId)).toEqual({ ok: true })
    const archived = await subject.settle(async () =>
      (await port.fetchArchive()).find(row => row.roomId === roomId)
    )
    expect(archived).toMatchObject({ name: 'Contract', isDirect: false })

    expect(await port.saveForget(roomId)).toEqual({ ok: true })
    expect((await port.fetchArchive()).some(row => row.roomId === roomId)).toBe(
      false
    )
    // Forgotten elsewhere too: the second one does not fail
    expect(await port.saveForget(roomId)).toEqual({ ok: true })
  })

  // Leaving is what the user wants to hold: a second press (two tabs, a slow
  // answer) must not fail nor archive the room twice (issue #740)
  it('answers a second leave as the first, and archives the room once', async () => {
    const roomId = await makeRoom()
    const first = await port.saveLeave(roomId)
    await subject.settle(async () =>
      (await port.fetchArchive()).find(row => row.roomId === roomId)
    )

    const second = await port.saveLeave(roomId)

    expect(first).toEqual({ ok: true })
    expect(second).toEqual(first)
    expect(
      (await port.fetchArchive()).filter(row => row.roomId === roomId)
    ).toHaveLength(1)
  })

  it('drops a room from the archive when the user joins it again', async () => {
    const roomId = await makeRoom({ isPublic: true })
    await port.saveLeave(roomId)
    await subject.settle(async () =>
      (await port.fetchArchive()).find(row => row.roomId === roomId)
    )

    expect(await port.saveJoin(roomId)).toEqual({ ok: true })

    await subject.settle(
      async () =>
        !(await port.fetchArchive()).some(row => row.roomId === roomId)
    )
  })

  it('previews a public room, joined or not, by its id', async () => {
    const roomId = await makeRoom({ name: 'Preview', isPublic: true })
    // Someone stays: a room nobody of the server is in is unknown to it
    expect(await port.saveMemberInvite(roomId, subject.otherUserId)).toEqual({
      ok: true
    })
    await subject.otherJoins(roomId)

    expect(await port.fetchRoomPreview(roomId, [])).toMatchObject({
      roomId,
      name: 'Preview',
      isJoined: true
    })

    await port.saveLeave(roomId)
    const left = await subject.settle(async () => {
      const preview = await port.fetchRoomPreview(roomId, [])
      return preview && !preview.isJoined && preview
    })
    expect(left).toMatchObject({ roomId, name: 'Preview', isJoined: false })
  })

  it('previews a room with no picture as having none', async () => {
    const roomId = await makeRoom({ name: 'Plain', isPublic: true })

    expect(await port.fetchRoomPreview(roomId, [])).toMatchObject({
      roomId,
      avatarUrl: null
    })
  })

  it('previews nothing at an address no room holds', async () => {
    const server = subject.userId.split(':').slice(1).join(':')

    expect(
      await port.fetchRoomPreview(
        `#nowhere-${String(Date.now())}:${server}`,
        []
      )
    ).toBeNull()
  })

  it('turns the encryption of a room on, for good', async () => {
    const roomId = await makeRoom()
    expect(await port.fetchRoomEncryption(roomId)).toBe(false)

    expect(await port.saveRoomEncryption(roomId)).toEqual({ ok: true })

    await subject.settle(async () => port.fetchRoomEncryption(roomId))
    const encrypted = await makeRoom({ isEncrypted: true })
    await subject.settle(async () => port.fetchRoomEncryption(encrypted))
  })

  describe('saveRoomSpace', () => {
    const idsOf = async (spaceId: string): Promise<string[]> =>
      (await port.fetchSpaceChildren(spaceId)).map(child => child.roomId)
    // Listed for the server, then synced by the client: the move reads the
    // old links of the client, so it must not start before the second.
    const listed = async (spaceId: string, roomId: string): Promise<true> => {
      await subject.settle(async () =>
        (await idsOf(spaceId)).includes(roomId) ? (true as const) : null
      )
      await subject.seenListed(spaceId, roomId)
      return true
    }
    const unlisted = (spaceId: string, roomId: string): Promise<true> =>
      subject.settle(async () =>
        (await idsOf(spaceId)).includes(roomId) ? null : (true as const)
      )

    it('moves a room that had no space into a space', async () => {
      const spaceId = await makeRoom({ kind: 'space' })
      const roomId = await makeRoom()

      expect(await port.saveRoomSpace(roomId, spaceId)).toEqual({ ok: true })

      await listed(spaceId, roomId)
    })

    it('takes the room out of its former space when it moves to another', async () => {
      const first = await makeRoom({ kind: 'space' })
      const second = await makeRoom({ kind: 'space' })
      const roomId = await makeRoom({ parentSpaceId: first })
      await listed(first, roomId)

      expect(await port.saveRoomSpace(roomId, second)).toEqual({ ok: true })

      await listed(second, roomId)
      await unlisted(first, roomId)
    })

    it('takes the room out of its space with null', async () => {
      const spaceId = await makeRoom({ kind: 'space' })
      const roomId = await makeRoom({ parentSpaceId: spaceId })
      await listed(spaceId, roomId)

      expect(await port.saveRoomSpace(roomId, null)).toEqual({ ok: true })

      await unlisted(spaceId, roomId)
    })

    it('takes a room that a space lists alone (no parent in the room) out of it when it moves to another', async () => {
      const first = await makeRoom({ kind: 'space' })
      const second = await makeRoom({ kind: 'space' })
      const roomId = await makeRoom()
      await subject.linkChildOnly(first, roomId)
      await listed(first, roomId)

      expect(await port.saveRoomSpace(roomId, second)).toEqual({ ok: true })

      await listed(second, roomId)
      await unlisted(first, roomId)
    })

    it('takes a room that a space lists alone out of it with null', async () => {
      const spaceId = await makeRoom({ kind: 'space' })
      const roomId = await makeRoom()
      await subject.linkChildOnly(spaceId, roomId)
      await listed(spaceId, roomId)

      expect(await port.saveRoomSpace(roomId, null)).toEqual({ ok: true })

      await unlisted(spaceId, roomId)
    })

    it('removes a leftover link of another space on a second try, the room already being in the target', async () => {
      const target = await makeRoom({ kind: 'space' })
      const stale = await makeRoom({ kind: 'space' })
      const roomId = await makeRoom({ parentSpaceId: target })
      await listed(target, roomId)
      await subject.linkChildOnly(stale, roomId)
      await listed(stale, roomId)

      expect(await port.saveRoomSpace(roomId, target)).toEqual({ ok: true })

      await unlisted(stale, roomId)
      expect(await idsOf(target)).toContain(roomId)
    })

    it('refuses a space the user may not add rooms to, and keeps the old link', async () => {
      const spaceId = await makeRoom({ kind: 'space' })
      const roomId = await makeRoom({ parentSpaceId: spaceId })
      await listed(spaceId, roomId)
      const foreign = await subject.otherSpace()

      expect(await port.saveRoomSpace(roomId, foreign)).toEqual({
        ok: false,
        error: 'forbidden'
      })

      expect(await idsOf(spaceId)).toContain(roomId)
      expect(await idsOf(foreign)).not.toContain(roomId)
    })

    describe('the restricted join rule of a room made in a space', () => {
      const joinRuleOf = (roomId: string): Promise<string> =>
        subject.settle(async () => {
          const { joinRule } = await port.fetchRoomAccess(roomId)
          return joinRule
        })

      it('lets the members of the space join, and follows the room to another space', async () => {
        const first = await makeRoom({ kind: 'space' })
        const second = await makeRoom({ kind: 'space' })
        const roomId = await makeRoom({ parentSpaceId: first })
        await listed(first, roomId)
        expect(await joinRuleOf(roomId)).toBe('other')

        expect(await port.saveRoomSpace(roomId, second)).toEqual({ ok: true })
        await listed(second, roomId)

        const rules = await subject.settle(async () => {
          const raw = await subject.joinRulesOf(roomId)
          return raw.allowedSpaces.includes(second) ? raw : null
        })
        expect(rules).toEqual({
          joinRule: 'restricted',
          allowedSpaces: [second]
        })
      })

      it('becomes invite-only when the room leaves its space', async () => {
        const spaceId = await makeRoom({ kind: 'space' })
        const roomId = await makeRoom({ parentSpaceId: spaceId })
        await listed(spaceId, roomId)
        expect(await joinRuleOf(roomId)).toBe('other')

        expect(await port.saveRoomSpace(roomId, null)).toEqual({ ok: true })
        await unlisted(spaceId, roomId)

        await subject.settle(async () =>
          (await port.fetchRoomAccess(roomId)).joinRule === 'invite'
            ? true
            : null
        )
        expect(await subject.joinRulesOf(roomId)).toEqual({
          joinRule: 'invite',
          allowedSpaces: []
        })
      })
    })

    it('leaves who can join the room as it was', async () => {
      const spaceId = await makeRoom({ kind: 'space' })
      const roomId = await makeRoom()
      expect(await port.saveRoomAccess(roomId, { joinRule: 'knock' })).toEqual({
        ok: true
      })
      const before = await subject.settle(async () => {
        const access = await port.fetchRoomAccess(roomId)
        return access.joinRule === 'knock' ? access : null
      })

      await port.saveRoomSpace(roomId, spaceId)
      await listed(spaceId, roomId)
      await port.saveRoomSpace(roomId, null)
      await unlisted(spaceId, roomId)

      expect(await port.fetchRoomAccess(roomId)).toEqual(before)
    })
  })
}
