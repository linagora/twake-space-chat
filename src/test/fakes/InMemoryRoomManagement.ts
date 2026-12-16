import {
  type MembersOptions,
  type RoomManagement,
  type RoomManagementError
} from '@/application/ports/RoomManagement'
import { type AttachmentUpload } from '@/domain/attachment'
import { type Result } from '@/domain/result'
import { type ArchivedRoom } from '@/domain/roomArchive'
import {
  ADMIN_LEVEL,
  computeRole,
  NO_ACTION_LEVELS,
  NO_PERMISSIONS,
  type ActionLevels,
  type ConversationLink,
  type CreateRoomResult,
  type FollowRequest,
  type NewRoom,
  type PageStyle,
  type PublicPage,
  type PublicRoom,
  type RoomInvite,
  type RoomPreview,
  type RoomMemberDetail,
  type JoinRuleChoice,
  type RoomAccess,
  type RoomPermissions,
  type SpaceChild
} from '@/domain/roomManagement'

/** Records what the use cases ask, for their tests. */
export class InMemoryRoomManagement implements RoomManagement {
  readonly created: NewRoom[] = []
  readonly directWith: string[] = []
  /** The rooms opened from the list that were made the conversation. */
  readonly adopted: string[] = []
  readonly answers: { roomId: string; accept: boolean }[] = []
  readonly joined: string[] = []
  /** The servers each join of `joined` went through. */
  readonly joinedVia: (readonly string[])[] = []
  readonly left: string[] = []
  readonly forgotten: string[] = []
  archive: ArchivedRoom[] = []
  readonly invited: { roomId: string; userId: string }[] = []
  readonly removed: { roomId: string; userId: string }[] = []
  readonly settings: { roomId: string; name?: string; topic?: string }[] = []
  readonly moves: { roomId: string; spaceId: string | null }[] = []
  readonly avatars: { roomId: string; file: AttachmentUpload }[] = []
  invites: RoomInvite[] = []
  members = new Map<string, RoomMemberDetail[]>()
  permissions = new Map<string, RoomPermissions>()
  spaceChildren = new Map<string, SpaceChild[]>()
  publicRooms: (PublicRoom & { avatarUrl?: string | null })[] = []
  publicPages: PublicPage[] = []
  readonly knocked: string[] = []
  followRequests = new Map<string, FollowRequest[]>()
  readonly pageStyles = new Map<string, PageStyle>()
  #error: RoomManagementError | null = null
  /** The accounts nobody holds: a direct room or an invitation is refused. */
  readonly unknownUsers = new Set<string>()
  /** The people whose server does not answer: refused as well, for now. */
  readonly unreachableUsers = new Set<string>()

  constructor(private readonly userId = '@me:test') {}

  #member(
    userId: string,
    powerLevel: number,
    isInvited = false
  ): RoomMemberDetail {
    return {
      userId,
      name: userId,
      avatarUrl: null,
      powerLevel,
      role: computeRole(powerLevel),
      isInvited,
      isBot: false,
      isReadOnly: false,
      isCreator: false,
      isOwner: false
    }
  }

  #setMembers(roomId: string, list: RoomMemberDetail[]): void {
    this.members.set(
      roomId,
      [...list].sort((a, b) => b.powerLevel - a.powerLevel)
    )
  }

  /** A member of the room, invited or not, keeping the order by level. */
  #upsert(roomId: string, member: RoomMemberDetail): void {
    this.#setMembers(roomId, [
      ...(this.members.get(roomId) ?? []).filter(
        other => other.userId !== member.userId
      ),
      member
    ])
  }

  /** Members with no entry in `users`: they follow the room's default level. */
  readonly #followsDefault = new Set<string>()

  /** The invited user accepts: the other party of a test, never the user. */
  memberJoins(roomId: string, userId: string): void {
    this.#followsDefault.add(`${roomId} ${userId}`)
    this.#upsert(roomId, this.#member(userId, 0))
  }

  /** Makes every following write fail with this error. */
  failWith(error: RoomManagementError): void {
    this.#error = error
  }

  #write(record: () => void): Promise<Result<RoomManagementError>> {
    if (this.#error) return Promise.resolve({ ok: false, error: this.#error })
    record()
    return Promise.resolve({ ok: true })
  }

  saveRoom(room: NewRoom): Promise<CreateRoomResult<RoomManagementError>> {
    if (this.#error) return Promise.resolve({ ok: false, error: this.#error })
    this.created.push(room)
    const roomId = `!new${String(this.created.length)}`
    this.#setMembers(roomId, [this.#member(this.userId, ADMIN_LEVEL)])
    if (room.parentSpaceId) {
      // In the clear and not public: restricted to the space, as the adapter does
      if (!room.isPublic) {
        this.access.set(roomId, { joinRule: 'other', isListed: false })
      }
      this.spaceChildren.set(room.parentSpaceId, [
        ...(this.spaceChildren.get(room.parentSpaceId) ?? []),
        {
          roomId,
          name: room.name,
          topic: room.topic || null,
          avatarUrl: null,
          memberCount: 1,
          isSpace: room.kind === 'space',
          isJoined: true,
          isJoinable: true
        }
      ])
    }
    if (room.isEncrypted) this.encryptedRooms.push(roomId)
    this.#names.set(roomId, { name: room.name, isDirect: false })
    this.#inRooms.add(roomId)
    return Promise.resolve({ ok: true, roomId })
  }

  /** What each call to `saveNotesRoom` asked for, in order. */
  readonly notesRequests: { name: string; avatarUrl: string | null }[] = []
  #notesRoomId: string | null = null

  /** One notes room, made once: the next calls give the same room. */
  saveNotesRoom(options: {
    name: string
    avatarUrl: string | null
  }): Promise<CreateRoomResult<RoomManagementError>> {
    if (this.#error) return Promise.resolve({ ok: false, error: this.#error })
    this.notesRequests.push(options)
    this.#notesRoomId ??= '!notes1'
    this.encryptedRooms.push(this.#notesRoomId)
    return Promise.resolve({ ok: true, roomId: this.#notesRoomId })
  }

  fetchDirectRoomId(userId: string): Promise<string | null> {
    return Promise.resolve(
      this.directWith.includes(userId) ? `!dm-${userId}` : null
    )
  }

  fetchConversationOf(roomId: string): Promise<ConversationLink | null> {
    const peerId = this.directWith.find(user => `!dm-${user}` === roomId)
    return Promise.resolve(
      peerId ? { peerId, conversationRoomId: roomId, formerRoomIds: [] } : null
    )
  }

  saveConversationAdoption(roomId: string): Promise<void> {
    this.adopted.push(roomId)
    return Promise.resolve()
  }

  readonly encryptedDirects: string[] = []
  readonly #names = new Map<string, { name: string; isDirect: boolean }>()
  /** The rooms the user created or joined, until they leave. */
  readonly #inRooms = new Set<string>()

  saveDirectRoom(
    userId: string,
    options: { isEncrypted?: boolean } = {}
  ): Promise<CreateRoomResult<RoomManagementError>> {
    if (this.#error) return Promise.resolve({ ok: false, error: this.#error })
    if (this.unknownUsers.has(userId))
      return Promise.resolve({ ok: false, error: 'unknown_user' })
    if (this.unreachableUsers.has(userId))
      return Promise.resolve({ ok: false, error: 'server_unreachable' })
    if (this.directWith.includes(userId))
      return Promise.resolve({ ok: true, roomId: `!dm-${userId}` })
    this.directWith.push(userId)
    if (options.isEncrypted === true) this.encryptedDirects.push(userId)
    return Promise.resolve({ ok: true, roomId: `!dm-${userId}` })
  }

  /** The other member of a direct room leaves it: it is theirs no longer. */
  directMemberLeaves(userId: string): void {
    const index = this.directWith.indexOf(userId)
    if (index !== -1) this.directWith.splice(index, 1)
  }

  fetchInvites(): Promise<readonly RoomInvite[]> {
    return Promise.resolve(this.invites)
  }

  saveInviteAnswer(
    roomId: string,
    accept: boolean
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => {
      this.answers.push({ roomId, accept })
      this.invites = this.invites.filter(invite => invite.roomId !== roomId)
    })
  }

  saveJoin(
    roomIdOrAlias: string,
    via: readonly string[] = []
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => {
      this.joined.push(roomIdOrAlias)
      this.joinedVia.push(via)
      this.#inRooms.add(roomIdOrAlias)
      this.archive = this.archive.filter(row => row.roomId !== roomIdOrAlias)
    })
  }

  saveLeave(roomId: string): Promise<Result<RoomManagementError>> {
    return this.#write(() => {
      this.left.push(roomId)
      this.#inRooms.delete(roomId)
      const room = this.#names.get(roomId)
      if (room)
        this.archive = [
          { roomId, ...room, leftAt: this.left.length },
          ...this.archive.filter(row => row.roomId !== roomId)
        ]
    })
  }

  fetchArchive(): Promise<readonly ArchivedRoom[]> {
    return Promise.resolve(this.archive)
  }

  saveForget(roomId: string): Promise<Result<RoomManagementError>> {
    return this.#write(() => {
      this.forgotten.push(roomId)
      this.archive = this.archive.filter(row => row.roomId !== roomId)
    })
  }

  saveMemberInvite(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>> {
    if (this.unknownUsers.has(userId))
      return Promise.resolve({ ok: false, error: 'unknown_user' })
    if (this.unreachableUsers.has(userId))
      return Promise.resolve({ ok: false, error: 'server_unreachable' })
    const known = (this.members.get(roomId) ?? []).find(
      member => member.userId === userId
    )
    const isBanned = (this.bannedMembers.get(roomId) ?? []).some(
      member => member.userId === userId
    )
    if (isBanned) return Promise.resolve({ ok: false, error: 'banned' })
    if (known && !known.isInvited)
      return Promise.resolve({ ok: false, error: 'already_member' })
    return this.#write(() => {
      this.invited.push({ roomId, userId })
      this.#followsDefault.add(`${roomId} ${userId}`)
      this.#upsert(roomId, this.#member(userId, 0, true))
    })
  }

  saveMemberRemoval(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => {
      this.removed.push({ roomId, userId })
      this.#setMembers(
        roomId,
        (this.members.get(roomId) ?? []).filter(m => m.userId !== userId)
      )
    })
  }

  readonly gifs: { roomId: string; enabled: boolean }[] = []

  saveRoomGifs(
    roomId: string,
    enabled: boolean
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => this.gifs.push({ roomId, enabled }))
  }

  readonly membersAddChannels: { spaceId: string; enabled: boolean }[] = []

  saveMembersAddChannels(
    spaceId: string,
    enabled: boolean
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => this.membersAddChannels.push({ spaceId, enabled }))
  }

  readonly scribes: { roomId: string; enabled: boolean }[] = []

  saveRoomScribe(
    roomId: string,
    enabled: boolean
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => this.scribes.push({ roomId, enabled }))
  }

  readonly encryptedRooms: string[] = []

  fetchRoomEncryption(roomId: string): Promise<boolean> {
    return Promise.resolve(this.encryptedRooms.includes(roomId))
  }

  saveRoomEncryption(roomId: string): Promise<Result<RoomManagementError>> {
    return this.#write(() => {
      if (!this.encryptedRooms.includes(roomId))
        this.encryptedRooms.push(roomId)
    })
  }

  readonly access = new Map<string, RoomAccess>()
  readonly accessSaves: {
    roomId: string
    joinRule?: string
    isListed?: boolean
  }[] = []

  fetchRoomAccess(roomId: string): Promise<RoomAccess> {
    return Promise.resolve(
      this.access.get(roomId) ?? { joinRule: 'invite', isListed: false }
    )
  }

  saveRoomAccess(
    roomId: string,
    change: { joinRule?: JoinRuleChoice; isListed?: boolean }
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => {
      this.accessSaves.push({ roomId, ...change })
      const before = this.access.get(roomId) ?? {
        joinRule: 'invite' as const,
        isListed: false
      }
      this.access.set(roomId, {
        joinRule: change.joinRule ?? before.joinRule,
        isListed: change.isListed ?? before.isListed
      })
    })
  }

  readonly publicPageSwitches: { roomId: string; enabled: boolean }[] = []

  saveRoomPublicPage(
    roomId: string,
    enabled: boolean
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => this.publicPageSwitches.push({ roomId, enabled }))
  }

  readonly banned: { roomId: string; userId: string }[] = []
  readonly unbanned: { roomId: string; userId: string }[] = []
  bannedMembers = new Map<string, RoomMemberDetail[]>()

  readonly reports: { roomId: string; reason: string }[] = []

  saveRoomReport(
    roomId: string,
    reason: string
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => this.reports.push({ roomId, reason }))
  }

  saveMemberBan(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => {
      this.banned.push({ roomId, userId })
      const member = (this.members.get(roomId) ?? []).find(
        other => other.userId === userId
      )
      this.#setMembers(
        roomId,
        (this.members.get(roomId) ?? []).filter(m => m.userId !== userId)
      )
      this.bannedMembers.set(roomId, [
        ...(this.bannedMembers.get(roomId) ?? []),
        { ...(member ?? this.#member(userId, 0)), isInvited: false }
      ])
    })
  }

  saveMemberUnban(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => {
      this.unbanned.push({ roomId, userId })
      this.bannedMembers.set(
        roomId,
        (this.bannedMembers.get(roomId) ?? []).filter(m => m.userId !== userId)
      )
    })
  }

  fetchBannedMembers(roomId: string): Promise<readonly RoomMemberDetail[]> {
    return Promise.resolve(this.bannedMembers.get(roomId) ?? [])
  }

  readonly levels: {
    roomId: string
    userId: string
    powerLevel: number | null
  }[] = []

  saveMemberLevel(
    roomId: string,
    userId: string,
    level: number | null
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => {
      const key = `${roomId} ${userId}`
      if (level === null) this.#followsDefault.add(key)
      else this.#followsDefault.delete(key)
      const powerLevel =
        level ?? this.permissions.get(roomId)?.defaultLevel ?? 0
      this.levels.push({ roomId, userId, powerLevel: level })
      const member = (this.members.get(roomId) ?? []).find(
        other => other.userId === userId
      )
      if (member)
        this.#upsert(roomId, {
          ...member,
          powerLevel,
          role: computeRole(powerLevel)
        })
    })
  }

  readonly transfers: { roomId: string; userId: string }[] = []

  saveOwnershipTransfer(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => this.transfers.push({ roomId, userId }))
  }

  /** Rooms whose full member list cannot be read (/members fails, #1361). */
  readonly membersUnreadable = new Set<string>()

  fetchMembers(
    roomId: string,
    options?: MembersOptions
  ): Promise<readonly RoomMemberDetail[]> {
    // As the adapter: the known ones, unless `strict` asks for a rejection
    if (this.membersUnreadable.has(roomId) && options?.strict)
      return Promise.reject(new Error('members unavailable'))
    const defaultLevel = this.permissions.get(roomId)?.defaultLevel ?? 0
    return Promise.resolve(
      (this.members.get(roomId) ?? []).map(member =>
        this.#followsDefault.has(`${roomId} ${member.userId}`)
          ? {
              ...member,
              powerLevel: defaultLevel,
              role: computeRole(defaultLevel)
            }
          : member
      )
    )
  }

  fetchPermissions(roomId: string): Promise<RoomPermissions> {
    return Promise.resolve(this.permissions.get(roomId) ?? NO_PERMISSIONS)
  }

  fetchActionLevels(_roomId: string): Promise<ActionLevels> {
    return Promise.resolve(NO_ACTION_LEVELS)
  }

  saveRoomSettings(
    roomId: string,
    settings: { name?: string; topic?: string }
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => this.settings.push({ roomId, ...settings }))
  }

  saveRoomSpace(
    roomId: string,
    spaceId: string | null
  ): Promise<Result<RoomManagementError>> {
    const rule = this.permissions.get(spaceId ?? '')
    if (spaceId !== null && rule && !rule.canAddChildren)
      return Promise.resolve({ ok: false, error: 'forbidden' })
    return this.#write(() => {
      this.moves.push({ roomId, spaceId })
      const before = this.access.get(roomId)
      // Out of any space a restricted room falls back to invite-only
      if (spaceId === null && before?.joinRule === 'other') {
        this.access.set(roomId, { ...before, joinRule: 'invite' })
      }
      let entry: SpaceChild | undefined
      for (const [id, children] of this.spaceChildren) {
        if (id === spaceId) continue
        entry ??= children.find(child => child.roomId === roomId)
        this.spaceChildren.set(
          id,
          children.filter(child => child.roomId !== roomId)
        )
      }
      if (spaceId === null) return
      const target = this.spaceChildren.get(spaceId) ?? []
      if (target.some(child => child.roomId === roomId)) return
      this.spaceChildren.set(spaceId, [
        ...target,
        entry ?? {
          roomId,
          name: this.#names.get(roomId)?.name ?? roomId,
          topic: null,
          avatarUrl: null,
          memberCount: 1,
          isSpace: false,
          isJoined: true,
          isJoinable: true
        }
      ])
    })
  }

  saveRoomAvatar(
    roomId: string,
    file: AttachmentUpload
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => this.avatars.push({ roomId, file }))
  }

  fetchSpaceChildren(spaceId: string): Promise<readonly SpaceChild[]> {
    return Promise.resolve(this.spaceChildren.get(spaceId) ?? [])
  }

  fetchPublicRooms(term: string): Promise<readonly PublicRoom[]> {
    const needle = term.toLowerCase()
    return Promise.resolve(
      this.publicRooms.filter(room => room.name.toLowerCase().includes(needle))
    )
  }

  fetchRoomPreview(roomIdOrAlias: string): Promise<RoomPreview | null> {
    const listed = this.publicRooms.find(
      room => room.roomId === roomIdOrAlias || room.alias === roomIdOrAlias
    )
    const created = this.#names.get(roomIdOrAlias)
    const room: (PublicRoom & { avatarUrl?: string | null }) | undefined =
      listed ??
      (created && {
        roomId: roomIdOrAlias,
        alias: null,
        name: created.name,
        topic: null,
        memberCount: this.members.get(roomIdOrAlias)?.length ?? 0,
        access: 'open',
        kind: 'channel'
      })
    return Promise.resolve(
      room
        ? {
            ...room,
            avatarUrl: room.avatarUrl ?? null,
            // Joined by its id or by its address, as the adapter knows both
            isJoined:
              this.#inRooms.has(room.roomId) ||
              (room.alias !== null && this.#inRooms.has(room.alias)),
            // Asked to join (knock), as the summary of the server says
            ...(this.knocked.includes(room.roomId) && { hasAsked: true })
          }
        : null
    )
  }

  fetchAllPublicRooms(): Promise<readonly PublicRoom[]> {
    return Promise.resolve(this.publicRooms)
  }

  fetchPublicPages(): Promise<readonly PublicPage[]> {
    return Promise.resolve(this.publicPages)
  }

  saveKnock(roomIdOrAlias: string): Promise<Result<RoomManagementError>> {
    return this.#write(() => this.knocked.push(roomIdOrAlias))
  }

  fetchFollowRequests(roomId: string): Promise<readonly FollowRequest[]> {
    return Promise.resolve(this.followRequests.get(roomId) ?? [])
  }

  fetchPageStyle(roomId: string): Promise<PageStyle> {
    return Promise.resolve(
      this.pageStyles.get(roomId) ?? { coverUrl: null, accentColor: null }
    )
  }

  readonly assistantRequests: {
    roomId: string
    assistantId: string
    requested: boolean
  }[] = []
  readonly assistantAnswers: {
    roomId: string
    assistantId: string
    accepted: boolean
  }[] = []

  saveAssistantRequest(
    roomId: string,
    assistantId: string,
    requested: boolean
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() =>
      this.assistantRequests.push({ roomId, assistantId, requested })
    )
  }

  saveAssistantAnswer(
    roomId: string,
    assistantId: string,
    accepted: boolean
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() =>
      this.assistantAnswers.push({ roomId, assistantId, accepted })
    )
  }

  savePageStyle(
    roomId: string,
    change: { cover?: AttachmentUpload; accentColor?: string }
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => {
      const style = this.pageStyles.get(roomId)
      this.pageStyles.set(roomId, {
        coverUrl: change.cover
          ? `mxc://test/${change.cover.name}`
          : (style?.coverUrl ?? null),
        accentColor: change.accentColor ?? style?.accentColor ?? null
      })
    })
  }
}
