import { type AttachmentUpload } from '@/domain/attachment'
import { type Result } from '@/domain/result'
import { type ArchivedRoom } from '@/domain/roomArchive'
import {
  type ActionLevels,
  type ConversationLink,
  type CreateRoomResult,
  type FollowRequest,
  type JoinRuleChoice,
  type NewRoom,
  type PageStyle,
  type PublicPage,
  type PublicRoom,
  type RoomPreview,
  type RoomAccess,
  type RoomInvite,
  type RoomMemberDetail,
  type RoomPermissions,
  type SpaceChild
} from '@/domain/roomManagement'

export type RoomManagementError =
  | 'forbidden'
  /** The server does not list rooms in its directory (403 on the PUT). */
  | 'listing_refused'
  | 'not_found'
  | 'request_failed'
  /** The address of a new Broadcast is another room's (D90). */
  | 'address_taken'
  /** An invitee banned from the room, or already in it. */
  | 'banned'
  | 'already_member'
  /** The suggestions listener may not join an encrypted room (D102). */
  | 'encrypted'
  /** No account holds this Matrix id. */
  | 'unknown_user'
  /** The person's server does not answer: down, or a wrong domain. */
  | 'server_unreachable'
  /** Synapse denies federation with the invitee's server (403 `Federation denied`). */
  | 'federation_restricted'
  /** The invitee's server or filter refused the invitation (`M_INVITE_BLOCKED`). */
  | 'invite_rejected'

export interface MembersOptions {
  strict?: boolean
  knownOnly?: boolean
}

export interface RoomManagement {
  saveRoom(room: NewRoom): Promise<CreateRoomResult<RoomManagementError>>
  saveDirectRoom(
    userId: string,
    options?: { isEncrypted?: boolean }
  ): Promise<CreateRoomResult<RoomManagementError>>
  saveNotesRoom(options: {
    name: string
    avatarUrl: string | null
  }): Promise<CreateRoomResult<RoomManagementError>>
  fetchDirectRoomId(userId: string): Promise<string | null>
  fetchConversationOf(roomId: string): Promise<ConversationLink | null>
  saveConversationAdoption(roomId: string): Promise<void>
  fetchInvites(): Promise<readonly RoomInvite[]>
  saveInviteAnswer(
    roomId: string,
    accept: boolean
  ): Promise<Result<RoomManagementError>>
  saveJoin(
    roomIdOrAlias: string,
    via?: readonly string[]
  ): Promise<Result<RoomManagementError>>
  fetchRoomPreview(
    roomIdOrAlias: string,
    via: readonly string[]
  ): Promise<RoomPreview | null>
  saveLeave(roomId: string): Promise<Result<RoomManagementError>>
  fetchArchive(): Promise<readonly ArchivedRoom[]>
  saveForget(roomId: string): Promise<Result<RoomManagementError>>
  saveMemberInvite(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>>
  saveMemberRemoval(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>>
  saveRoomGifs(
    roomId: string,
    enabled: boolean
  ): Promise<Result<RoomManagementError>>
  saveMembersAddChannels(
    spaceId: string,
    enabled: boolean
  ): Promise<Result<RoomManagementError>>
  saveRoomScribe(
    roomId: string,
    enabled: boolean
  ): Promise<Result<RoomManagementError>>
  saveRoomPublicPage(
    roomId: string,
    enabled: boolean
  ): Promise<Result<RoomManagementError>>
  fetchRoomAccess(roomId: string): Promise<RoomAccess>
  saveRoomAccess(
    roomId: string,
    change: { joinRule?: JoinRuleChoice; isListed?: boolean }
  ): Promise<Result<RoomManagementError>>
  fetchRoomEncryption(roomId: string): Promise<boolean>
  saveRoomEncryption(roomId: string): Promise<Result<RoomManagementError>>
  saveRoomReport(
    roomId: string,
    reason: string
  ): Promise<Result<RoomManagementError>>
  saveMemberBan(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>>
  saveMemberUnban(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>>
  saveMemberLevel(
    roomId: string,
    userId: string,
    powerLevel: number | null
  ): Promise<Result<RoomManagementError>>
  saveOwnershipTransfer(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>>
  fetchMembers(
    roomId: string,
    options?: MembersOptions
  ): Promise<readonly RoomMemberDetail[]>
  fetchBannedMembers(roomId: string): Promise<readonly RoomMemberDetail[]>
  fetchPermissions(roomId: string): Promise<RoomPermissions>
  fetchActionLevels(roomId: string): Promise<ActionLevels>
  saveRoomSettings(
    roomId: string,
    settings: { name?: string; topic?: string }
  ): Promise<Result<RoomManagementError>>
  saveRoomSpace(
    roomId: string,
    spaceId: string | null
  ): Promise<Result<RoomManagementError>>
  saveRoomAvatar(
    roomId: string,
    file: AttachmentUpload
  ): Promise<Result<RoomManagementError>>
  fetchSpaceChildren(spaceId: string): Promise<readonly SpaceChild[]>
  fetchPublicRooms(term: string): Promise<readonly PublicRoom[]>
  fetchAllPublicRooms(): Promise<readonly PublicRoom[]>
  fetchPublicPages(term: string): Promise<readonly PublicPage[]>
  saveKnock(roomIdOrAlias: string): Promise<Result<RoomManagementError>>
  fetchFollowRequests(roomId: string): Promise<readonly FollowRequest[]>
  fetchPageStyle(roomId: string): Promise<PageStyle>
  saveAssistantRequest(
    roomId: string,
    assistantId: string,
    requested: boolean
  ): Promise<Result<RoomManagementError>>
  saveAssistantAnswer(
    roomId: string,
    assistantId: string,
    accepted: boolean
  ): Promise<Result<RoomManagementError>>
  savePageStyle(
    roomId: string,
    change: { cover?: AttachmentUpload; accentColor?: string }
  ): Promise<Result<RoomManagementError>>
}
