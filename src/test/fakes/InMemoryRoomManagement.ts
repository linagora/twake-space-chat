import {
  type RoomManagement,
  type RoomManagementError
} from '@/application/ports/RoomManagement'
import { type AttachmentUpload } from '@/domain/attachment'
import { type Result } from '@/domain/result'
import { type ArchivedRoom } from '@/domain/roomArchive'
import {
  NO_ACTION_LEVELS,
  NO_PERMISSIONS,
  type ActionLevels,
  type CreateRoomResult,
  type FollowRequest,
  type NewRoom,
  type PageStyle,
  type PublicPage,
  type PublicRoom,
  type RoomInvite,
  type RoomMemberDetail,
  type RoomPermissions,
  type SpaceChild
} from '@/domain/roomManagement'

/** Records what the use cases ask, for their tests. */
export class InMemoryRoomManagement implements RoomManagement {
  readonly created: NewRoom[] = []
  readonly directWith: string[] = []
  readonly answers: { roomId: string; accept: boolean }[] = []
  readonly joined: string[] = []
  readonly left: string[] = []
  readonly forgotten: string[] = []
  archive: ArchivedRoom[] = []
  readonly invited: { roomId: string; userId: string }[] = []
  readonly removed: { roomId: string; userId: string }[] = []
  readonly settings: { roomId: string; name?: string; topic?: string }[] = []
  readonly avatars: { roomId: string; file: AttachmentUpload }[] = []
  invites: RoomInvite[] = []
  members = new Map<string, RoomMemberDetail[]>()
  permissions = new Map<string, RoomPermissions>()
  spaceChildren = new Map<string, SpaceChild[]>()
  publicRooms: PublicRoom[] = []
  publicPages: PublicPage[] = []
  readonly knocked: string[] = []
  followRequests = new Map<string, FollowRequest[]>()
  readonly pageStyles = new Map<string, PageStyle>()
  #error: RoomManagementError | null = null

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
    return Promise.resolve({
      ok: true,
      roomId: `!new${String(this.created.length)}`
    })
  }

  fetchDirectRoomId(userId: string): Promise<string | null> {
    return Promise.resolve(
      this.directWith.includes(userId) ? `!dm-${userId}` : null
    )
  }

  readonly encryptedDirects: string[] = []

  saveDirectRoom(
    userId: string,
    options: { isEncrypted?: boolean } = {}
  ): Promise<CreateRoomResult<RoomManagementError>> {
    if (this.#error) return Promise.resolve({ ok: false, error: this.#error })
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

  saveJoin(roomIdOrAlias: string): Promise<Result<RoomManagementError>> {
    return this.#write(() => this.joined.push(roomIdOrAlias))
  }

  saveLeave(roomId: string): Promise<Result<RoomManagementError>> {
    return this.#write(() => this.left.push(roomId))
  }

  fetchArchive(): Promise<readonly ArchivedRoom[]> {
    return Promise.resolve(this.archive)
  }

  saveForget(roomId: string): Promise<Result<RoomManagementError>> {
    return this.#write(() => this.forgotten.push(roomId))
  }

  saveMemberInvite(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => this.invited.push({ roomId, userId }))
  }

  saveMemberRemoval(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => this.removed.push({ roomId, userId }))
  }

  readonly gifs: { roomId: string; enabled: boolean }[] = []

  saveRoomGifs(
    roomId: string,
    enabled: boolean
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => this.gifs.push({ roomId, enabled }))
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
    return this.#write(() => this.encryptedRooms.push(roomId))
  }

  readonly publicPageSwitches: { roomId: string; enabled: boolean }[] = []

  saveRoomPublicPage(
    roomId: string,
    enabled: boolean
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => this.publicPageSwitches.push({ roomId, enabled }))
  }

  readonly banned: { roomId: string; userId: string; reason: string | null }[] =
    []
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
    userId: string,
    reason: string | null
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => this.banned.push({ roomId, userId, reason }))
  }

  saveMemberUnban(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => this.unbanned.push({ roomId, userId }))
  }

  fetchBannedMembers(roomId: string): Promise<readonly RoomMemberDetail[]> {
    return Promise.resolve(this.bannedMembers.get(roomId) ?? [])
  }

  readonly levels: { roomId: string; userId: string; powerLevel: number }[] = []

  saveMemberLevel(
    roomId: string,
    userId: string,
    powerLevel: number
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => this.levels.push({ roomId, userId, powerLevel }))
  }

  readonly transfers: { roomId: string; userId: string }[] = []

  saveOwnershipTransfer(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>> {
    return this.#write(() => this.transfers.push({ roomId, userId }))
  }

  fetchMembers(roomId: string): Promise<readonly RoomMemberDetail[]> {
    return Promise.resolve(this.members.get(roomId) ?? [])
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
