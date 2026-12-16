import { EventType, type MatrixClient } from 'matrix-js-sdk'

import {
  type MembersOptions,
  type RoomManagement,
  type RoomManagementError
} from '@/application/ports/RoomManagement'
import { type AttachmentUpload } from '@/domain/attachment'
import { type Result } from '@/domain/result'
import { GIFS_STATE_TYPE, SCRIBE_STATE_TYPE } from '@/domain/room'
import { type ArchivedRoom } from '@/domain/roomArchive'
import {
  type ActionLevels,
  type CreateRoomResult,
  type ConversationLink,
  type FollowRequest,
  type JoinRuleChoice,
  type NewRoom,
  type PageStyle,
  type PublicPage,
  type PublicRoom,
  type RoomAccess,
  type RoomInvite,
  type RoomMemberDetail,
  type RoomPermissions,
  type RoomPreview,
  type SpaceChild
} from '@/domain/roomManagement'

import { AssistantRequests } from './AssistantRequests'
import { RoomArchiveKeeper } from './RoomArchiveKeeper'
import {
  adoptConversation,
  createDirectRoom,
  directScopeOf,
  readConversationOf,
  readDirectRoomId,
  type DirectScope
} from './directRooms'
import { saveNotesRoom, type NotesRoomOptions } from './notesRoom'
import {
  readAllPublicRooms,
  readPublicPages,
  readPublicRooms,
  readRoomPreview,
  readSpaceChildren
} from './publicRooms'
import {
  changeRoomAccess,
  changeRoomPublicPage,
  joinRoom,
  knockRoom,
  readRoomAccess
} from './roomAccess'
import { createRoom, ENCRYPTION_STATE } from './roomCreation'
import { isRoomEncrypted } from './roomEncryption'
import { answerInvite, inviteMember, readInvites } from './roomInvites'
import { attempt, viaFor } from './roomManagementSupport'
import {
  readBannedMembers,
  readFollowRequests,
  readMembers
} from './roomMembers'
import {
  ownershipTransferContent,
  powerLevelsOf,
  readActionLevels,
  readPermissions
} from './roomPermissions'
import {
  changePageStyle,
  changeMembersAddChannels,
  changeRoomAvatar,
  changeRoomSettings,
  changeRoomState,
  readPageStyle
} from './roomSettings'
import { moveRoomToSpace } from './spaceLinks'

export { buildCreateRoomOptions } from './roomCreation'
export { hasCreators, isSpaceManaged, spaceBridgeOf } from './roomPermissions'
export { ownershipTransferContent }

type Saved = Promise<Result<RoomManagementError>>

export class MatrixRoomManagement implements RoomManagement {
  readonly #client: MatrixClient
  readonly #archive: RoomArchiveKeeper
  readonly #assistant: AssistantRequests
  /** `suggestions_user_id` of the well-known: no person (D74); the repository. */
  readonly #direct: DirectScope

  constructor(
    client: MatrixClient,
    options: {
      suggestionsUserId?: string | null
      /** `side_service.user_id` of the well-known: no person either. */
      sideServiceUserId?: string | null
      /** The repository of the same client. */
      repository?: DirectScope['discovery']
    } = {}
  ) {
    this.#client = client
    this.#direct = directScopeOf(options)
    this.#archive = new RoomArchiveKeeper(client)
    this.#assistant = new AssistantRequests(client)
  }

  fetchArchive(): Promise<readonly ArchivedRoom[]> {
    return Promise.resolve(this.#archive.list())
  }

  saveForget(roomId: string): Saved {
    return this.#archive.forget(roomId)
  }

  saveLeave(roomId: string): Saved {
    return this.#archive.leave(roomId)
  }

  async saveJoin(roomIdOrAlias: string, via: readonly string[] = []): Saved {
    const result = await joinRoom(this.#client, roomIdOrAlias, via)
    if (result.ok) await this.#archive.dropAfterJoin(roomIdOrAlias)
    return result
  }

  saveRoom(room: NewRoom): Promise<CreateRoomResult<RoomManagementError>> {
    return createRoom(this.#client, room)
  }

  saveNotesRoom(
    options: NotesRoomOptions
  ): Promise<CreateRoomResult<RoomManagementError>> {
    return saveNotesRoom(this.#client, options)
  }

  fetchDirectRoomId(userId: string): Promise<string | null> {
    return readDirectRoomId(this.#client, userId, this.#direct.quietIds)
  }

  fetchConversationOf(roomId: string): Promise<ConversationLink | null> {
    return readConversationOf(this.#client, roomId, this.#direct)
  }

  saveConversationAdoption(roomId: string): Promise<void> {
    return adoptConversation(this.#client, roomId, this.#direct)
  }

  saveDirectRoom(
    userId: string,
    options: { isEncrypted?: boolean } = {}
  ): Promise<CreateRoomResult<RoomManagementError>> {
    return createDirectRoom(this.#client, userId, options, this.#direct)
  }

  fetchInvites(): Promise<readonly RoomInvite[]> {
    return Promise.resolve(readInvites(this.#client))
  }

  saveInviteAnswer(roomId: string, accept: boolean): Saved {
    return answerInvite(this.#client, roomId, accept)
  }

  saveMemberInvite(roomId: string, userId: string): Saved {
    return inviteMember(this.#client, roomId, userId)
  }

  saveMemberRemoval(roomId: string, userId: string): Saved {
    return attempt(() => this.#client.kick(roomId, userId))
  }

  saveMemberBan(roomId: string, userId: string): Saved {
    return attempt(() => this.#client.ban(roomId, userId))
  }

  saveMemberUnban(roomId: string, userId: string): Saved {
    return attempt(() => this.#client.unban(roomId, userId))
  }

  saveMemberLevel(
    roomId: string,
    userId: string,
    powerLevel: number | null
  ): Saved {
    // The SDK types the level as number | undefined but deletes the entry on null
    return attempt(() =>
      this.#client.setPowerLevel(roomId, userId, powerLevel ?? undefined)
    )
  }

  saveOwnershipTransfer(roomId: string, userId: string): Saved {
    const room = this.#client.getRoom(roomId)
    if (!room) return Promise.resolve({ ok: false, error: 'not_found' })
    const ownerId = this.#client.getUserId() ?? ''
    return attempt(() =>
      this.#client.sendStateEvent(
        roomId,
        EventType.RoomPowerLevels,
        ownershipTransferContent(powerLevelsOf(room), ownerId, userId),
        ''
      )
    )
  }

  fetchMembers(
    roomId: string,
    options?: MembersOptions
  ): Promise<readonly RoomMemberDetail[]> {
    return readMembers(this.#client, roomId, options)
  }

  fetchBannedMembers(roomId: string): Promise<readonly RoomMemberDetail[]> {
    return readBannedMembers(this.#client, roomId)
  }

  fetchFollowRequests(roomId: string): Promise<readonly FollowRequest[]> {
    return readFollowRequests(this.#client, roomId)
  }

  fetchActionLevels(roomId: string): Promise<ActionLevels> {
    return Promise.resolve(readActionLevels(this.#client.getRoom(roomId)))
  }

  fetchPermissions(roomId: string): Promise<RoomPermissions> {
    return Promise.resolve(
      readPermissions(
        this.#client.getRoom(roomId),
        this.#client.getUserId() ?? ''
      )
    )
  }

  saveRoomGifs(roomId: string, enabled: boolean): Saved {
    return changeRoomState(this.#client, roomId, GIFS_STATE_TYPE, { enabled })
  }

  saveMembersAddChannels(spaceId: string, enabled: boolean): Saved {
    return changeMembersAddChannels(this.#client, spaceId, enabled)
  }

  saveRoomScribe(roomId: string, enabled: boolean): Saved {
    return changeRoomState(this.#client, roomId, SCRIBE_STATE_TYPE, {
      enabled
    })
  }

  fetchRoomEncryption(roomId: string): Promise<boolean> {
    return isRoomEncrypted(this.#client, roomId)
  }

  saveRoomEncryption(roomId: string): Saved {
    return changeRoomState(
      this.#client,
      roomId,
      EventType.RoomEncryption,
      ENCRYPTION_STATE.content
    )
  }

  saveRoomPublicPage(roomId: string, enabled: boolean): Saved {
    return changeRoomPublicPage(this.#client, roomId, enabled)
  }

  fetchRoomAccess(roomId: string): Promise<RoomAccess> {
    return readRoomAccess(this.#client, roomId)
  }

  saveRoomAccess(
    roomId: string,
    change: { joinRule?: JoinRuleChoice; isListed?: boolean }
  ): Saved {
    return changeRoomAccess(this.#client, roomId, change)
  }

  saveRoomReport(roomId: string, reason: string): Saved {
    return attempt(() => this.#client.reportRoom(roomId, reason))
  }

  saveRoomSettings(
    roomId: string,
    settings: { name?: string; topic?: string }
  ): Saved {
    return changeRoomSettings(this.#client, roomId, settings)
  }

  saveRoomSpace(roomId: string, spaceId: string | null): Saved {
    const domain = this.#client.getDomain()
    return attempt(() =>
      moveRoomToSpace(this.#client, roomId, spaceId, {
        child: viaFor(roomId, domain),
        parent: spaceId === null ? [] : viaFor(spaceId, domain)
      })
    )
  }

  saveRoomAvatar(roomId: string, file: AttachmentUpload): Saved {
    return changeRoomAvatar(this.#client, roomId, file)
  }

  saveKnock(roomIdOrAlias: string): Saved {
    return knockRoom(this.#client, roomIdOrAlias)
  }

  fetchPageStyle(roomId: string): Promise<PageStyle> {
    return Promise.resolve(readPageStyle(this.#client, roomId))
  }

  savePageStyle(
    roomId: string,
    change: { cover?: AttachmentUpload; accentColor?: string }
  ): Saved {
    return changePageStyle(this.#client, roomId, change)
  }

  saveAssistantRequest(
    roomId: string,
    assistantId: string,
    requested: boolean
  ): Saved {
    return this.#assistant.request(roomId, assistantId, requested)
  }

  saveAssistantAnswer(
    roomId: string,
    assistantId: string,
    accepted: boolean
  ): Saved {
    return this.#assistant.answer(roomId, assistantId, accepted)
  }

  fetchPublicPages(term: string): Promise<readonly PublicPage[]> {
    return readPublicPages(this.#client, term)
  }

  fetchSpaceChildren(spaceId: string): Promise<readonly SpaceChild[]> {
    return readSpaceChildren(this.#client, spaceId)
  }

  fetchPublicRooms(term: string): Promise<readonly PublicRoom[]> {
    return readPublicRooms(this.#client, term)
  }

  fetchRoomPreview(
    roomIdOrAlias: string,
    via: readonly string[]
  ): Promise<RoomPreview | null> {
    return readRoomPreview(this.#client, roomIdOrAlias, via)
  }

  fetchAllPublicRooms(): Promise<readonly PublicRoom[]> {
    return readAllPublicRooms(this.#client)
  }
}
