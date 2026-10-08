import {
  type RoomManagement,
  type RoomManagementError
} from '@/application/ports/RoomManagement'
import { type AttachmentUpload } from '@/domain/attachment'
import { type Result } from '@/domain/result'
import { type ArchivedRoom } from '@/domain/roomArchive'
import {
  NO_PERMISSIONS,
  type CreateRoomResult,
  type NewRoom,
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

  saveDirectRoom(
    userId: string
  ): Promise<CreateRoomResult<RoomManagementError>> {
    if (this.#error) return Promise.resolve({ ok: false, error: this.#error })
    this.directWith.push(userId)
    return Promise.resolve({ ok: true, roomId: `!dm-${userId}` })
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

  fetchMembers(roomId: string): Promise<readonly RoomMemberDetail[]> {
    return Promise.resolve(this.members.get(roomId) ?? [])
  }

  fetchPermissions(roomId: string): Promise<RoomPermissions> {
    return Promise.resolve(this.permissions.get(roomId) ?? NO_PERMISSIONS)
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
}
