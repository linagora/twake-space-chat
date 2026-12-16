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

/** `forbidden`: the power levels of the user do not allow it. */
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

/** How `fetchMembers` reads a room whose full member list fails (#1361). */
export interface MembersOptions {
  /**
   * A rejection instead of the members already known: for the Members tab
   * alone, which says it could not load and offers « Retry ».
   */
  strict?: boolean
  /**
   * Only the members the client already holds, with no `/members` request:
   * for a read that must cost nothing on every opened room (D946).
   */
  knownOnly?: boolean
}

/**
 * Creating, joining, leaving rooms and managing their members and settings:
 * the organisation of the conversations, apart from reading and writing them.
 */
export interface RoomManagement {
  saveRoom(room: NewRoom): Promise<CreateRoomResult<RoomManagementError>>
  /**
   * The direct conversation with this user: the existing one, or a new one,
   * in the clear unless `isEncrypted` (D203).
   */
  saveDirectRoom(
    userId: string,
    options?: { isEncrypted?: boolean }
  ): Promise<CreateRoomResult<RoomManagementError>>
  /**
   * The notes room of the user: the one of the account data if it is still
   * there, else a new one, encrypted, alone, named and with the avatar given.
   */
  saveNotesRoom(options: {
    name: string
    avatarUrl: string | null
  }): Promise<CreateRoomResult<RoomManagementError>>
  /** The direct conversation with this user if there is one, never a new one. */
  fetchDirectRoomId(userId: string): Promise<string | null>
  /**
   * The person of a room of two and the conversation with them, null for a
   * room that leads to no person. Read only.
   */
  fetchConversationOf(roomId: string): Promise<ConversationLink | null>
  /**
   * A room of two opened from the list that is the conversation with its
   * person is listed as theirs, and its empty duplicates left. Makes no
   * room, invites nobody, never fails.
   */
  saveConversationAdoption(roomId: string): Promise<void>
  fetchInvites(): Promise<readonly RoomInvite[]>
  saveInviteAnswer(
    roomId: string,
    accept: boolean
  ): Promise<Result<RoomManagementError>>
  /**
   * Joins a room by id or alias (a channel found in a space), through the
   * servers a link names (`via`) when it is on another server.
   */
  saveJoin(
    roomIdOrAlias: string,
    via?: readonly string[]
  ): Promise<Result<RoomManagementError>>
  /** A room by id or alias, joined or not, on any server; null if unknown. */
  fetchRoomPreview(
    roomIdOrAlias: string,
    via: readonly string[]
  ): Promise<RoomPreview | null>
  saveLeave(roomId: string): Promise<Result<RoomManagementError>>
  /** The rooms the user left, newest first (D76). */
  fetchArchive(): Promise<readonly ArchivedRoom[]>
  /** Forgets a left room: the homeserver drops it, so does the archive. */
  saveForget(roomId: string): Promise<Result<RoomManagementError>>
  saveMemberInvite(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>>
  saveMemberRemoval(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>>
  /** Turns the GIFs of the room on or off for every member (D146). */
  saveRoomGifs(
    roomId: string,
    enabled: boolean
  ): Promise<Result<RoomManagementError>>
  /** Lets the members of a space add channels to it, or stops it (D952). */
  saveMembersAddChannels(
    spaceId: string,
    enabled: boolean
  ): Promise<Result<RoomManagementError>>
  /** Turns the Scribe of the encrypted room on or off (D215). */
  saveRoomScribe(
    roomId: string,
    enabled: boolean
  ): Promise<Result<RoomManagementError>>
  /** Turns the public web page of the room on or off (D178). */
  saveRoomPublicPage(
    roomId: string,
    enabled: boolean
  ): Promise<Result<RoomManagementError>>
  /** Who can join the room and whether the directory lists it (D516). */
  fetchRoomAccess(roomId: string): Promise<RoomAccess>
  /** Changes the join rule and/or the listing in the room directory (D516). */
  saveRoomAccess(
    roomId: string,
    change: { joinRule?: JoinRuleChoice; isListed?: boolean }
  ): Promise<Result<RoomManagementError>>
  /** Whether the room has end-to-end encryption on. */
  fetchRoomEncryption(roomId: string): Promise<boolean>
  /** Turns the end-to-end encryption of the room on, for good (D203). */
  saveRoomEncryption(roomId: string): Promise<Result<RoomManagementError>>
  /** Reports the room to the administrators of the homeserver. */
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
  /**
   * Sets the level of a member. `null` removes their entry, so they have the
   * room's default level (`users_default`), which is not always 0.
   */
  saveMemberLevel(
    roomId: string,
    userId: string,
    powerLevel: number | null
  ): Promise<Result<RoomManagementError>>
  /** One power levels update: the member to 100, the user to 50 (D95). */
  saveOwnershipTransfer(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>>
  /**
   * Joined and invited members, highest level first; the members already
   * known when the full list cannot be read, unless `strict` (MembersOptions).
   */
  fetchMembers(
    roomId: string,
    options?: MembersOptions
  ): Promise<readonly RoomMemberDetail[]>
  /** The members banned from the room. */
  fetchBannedMembers(roomId: string): Promise<readonly RoomMemberDetail[]>
  fetchPermissions(roomId: string): Promise<RoomPermissions>
  /** The power level the room asks for each action of the roles. */
  fetchActionLevels(roomId: string): Promise<ActionLevels>
  saveRoomSettings(
    roomId: string,
    settings: { name?: string; topic?: string }
  ): Promise<Result<RoomManagementError>>
  /** Puts the room in that space, out of its former one; null: out of its space. Join rules stay. */
  saveRoomSpace(
    roomId: string,
    spaceId: string | null
  ): Promise<Result<RoomManagementError>>
  saveRoomAvatar(
    roomId: string,
    file: AttachmentUpload
  ): Promise<Result<RoomManagementError>>
  /** The rooms of a space, joined or not. */
  fetchSpaceChildren(spaceId: string): Promise<readonly SpaceChild[]>
  /** The rooms of the public directory of the homeserver matching `term`. */
  fetchPublicRooms(term: string): Promise<readonly PublicRoom[]>
  /** Every room of the public directory of the homeserver, page after page. */
  fetchAllPublicRooms(): Promise<readonly PublicRoom[]>
  /** The Broadcasts of the public directory matching `term` (D90). */
  fetchPublicPages(term: string): Promise<readonly PublicPage[]>
  /** Asks to join a room on approval (knock). */
  saveKnock(roomIdOrAlias: string): Promise<Result<RoomManagementError>>
  /** Who asks to join the room; approved by an invitation, refused by a kick. */
  fetchFollowRequests(roomId: string): Promise<readonly FollowRequest[]>
  fetchPageStyle(roomId: string): Promise<PageStyle>
  /** Asks the other members to let this assistant in, or withdraws it (D132). */
  saveAssistantRequest(
    roomId: string,
    assistantId: string,
    requested: boolean
  ): Promise<Result<RoomManagementError>>
  /** The answer of the user to a request for this assistant (D132). */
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
