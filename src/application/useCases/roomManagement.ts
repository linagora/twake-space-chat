import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type MembersOptions,
  type RoomManagement,
  type RoomManagementError
} from '@/application/ports/RoomManagement'
import { type AttachmentUpload } from '@/domain/attachment'
import { type Result } from '@/domain/result'
import { type ArchivedRoom } from '@/domain/roomArchive'
import {
  isValidSlug,
  levelOfRole,
  type ActionLevels,
  type ConversationLink,
  parseMatrixUserId,
  type MemberRole,
  type CreateRoomResult,
  type JoinRuleChoice,
  type NewRoom,
  type PublicRoom,
  type RoomPreview,
  type RoomAccess,
  type RoomInvite,
  type RoomMemberDetail,
  type RoomPermissions,
  type SpaceChild
} from '@/domain/roomManagement'
import { isNameTooLong, nonBlank } from '@/domain/text'

import { tracked } from './tracked'

interface Deps {
  roomManagement: RoomManagement
  analytics: Analytics
}

export type CreateRoomError =
  | 'empty_name'
  /** Longer than `MAX_NAME_LENGTH` (D351). */
  | 'name_too_long'
  /** The address of an open Broadcast (D90): letters, digits and dashes. */
  | 'invalid_address'
  | RoomManagementError

export type CreateRoom = (
  room: NewRoom,
  input: InputMethod
) => Promise<CreateRoomResult<CreateRoomError>>

export function makeCreateRoom({
  roomManagement,
  analytics,
  suggestionsUserId = null
}: Deps & { suggestionsUserId?: string | null }): CreateRoom {
  // On by default (D74, D102): the app creates rooms in the clear only, so any
  // room it creates here, in a space or not, is one the listener reads.
  // Removing it is the switch of the room; a failed invitation is that switch
  // still off, never a failed creation (never in an encrypted one, which it
  // could not read, D187). Not waited for: the room opens as soon as it exists
  const inviteListener = (roomId: string, isEncrypted?: boolean): void => {
    if (suggestionsUserId && !isEncrypted) {
      void roomManagement
        .saveMemberInvite(roomId, suggestionsUserId)
        .catch(() => undefined)
    }
  }
  return (room, input) =>
    tracked(
      analytics,
      {
        name: 'room_created',
        kind: room.kind,
        isInSpace: room.parentSpaceId !== null,
        isPublic: room.isPublic === true || room.page?.access === 'open',
        isEncrypted: room.isEncrypted === true && room.isPublic !== true,
        ...(room.page ? { access: room.page.access } : {}),
        input
      },
      async (): Promise<CreateRoomResult<CreateRoomError>> => {
        const name = nonBlank(room.name)
        if (name === null) return { ok: false, error: 'empty_name' }
        if (isNameTooLong(name)) return { ok: false, error: 'name_too_long' }
        const page = room.kind === 'page' ? room.page : undefined
        if (page?.access === 'open' && !isValidSlug(page.slug)) {
          return { ok: false, error: 'invalid_address' }
        }
        const created = await roomManagement.saveRoom({
          ...room,
          name,
          topic: room.topic.trim()
        })
        if (!created.ok) return created
        inviteListener(created.roomId, room.isEncrypted)
        // A space is no conversation (D170): a new one comes with its first
        // channel, open to its members. A failure leaves the space, whose
        // card offers a new group chat
        if (room.kind === 'space') {
          const general = await roomManagement.saveRoom({
            name: room.name,
            topic: '',
            kind: 'discussion',
            parentSpaceId: created.roomId,
            isSuggested: true,
            ...(room.isEncrypted ? { isEncrypted: true } : {})
          })
          if (general.ok) inviteListener(general.roomId, room.isEncrypted)
        }
        return created
      },
      errorCode => ({ name: 'room_create_failed', errorCode })
    )
}

export type StartDirectChatError = 'invalid_user' | RoomManagementError

/** A direct conversation with a Matrix id typed or picked among contacts. */
export type StartDirectChat = (
  userId: string,
  input: InputMethod
) => Promise<CreateRoomResult<StartDirectChatError>>

export function makeStartDirectChat({
  roomManagement,
  analytics
}: Deps): StartDirectChat {
  return (text, input) =>
    tracked(
      analytics,
      { name: 'direct_room_created', input },
      async (): Promise<CreateRoomResult<StartDirectChatError>> => {
        const userId = parseMatrixUserId(text)
        if (userId === null) return { ok: false, error: 'invalid_user' }
        return roomManagement.saveDirectRoom(userId)
      },
      errorCode => ({ name: 'direct_room_create_failed', errorCode })
    )
}

/** « My notes (you) »: opens the notes room, made once (the name and the avatar are the user's). */
export type OpenMyNotes = (
  options: { name: string; avatarUrl: string | null },
  input: InputMethod
) => Promise<CreateRoomResult<RoomManagementError>>

export function makeOpenMyNotes({
  roomManagement,
  analytics
}: Deps): OpenMyNotes {
  return async (options, input) => {
    const result = await roomManagement.saveNotesRoom(options)
    analytics.track(
      result.ok
        ? { name: 'notes_room_opened', input }
        : { name: 'notes_room_open_failed', errorCode: result.error }
    )
    return result
  }
}

/** The person of a room of two and the conversation with them (PR #1379). */
export type FetchConversationOf = (
  roomId: string
) => Promise<ConversationLink | null>

export function makeFetchConversationOf({
  roomManagement
}: Pick<Deps, 'roomManagement'>): FetchConversationOf {
  // A failure rejects: the screen asks again, no link is never cached
  return roomId => roomManagement.fetchConversationOf(roomId)
}

/** A room of two opened from the list becomes the conversation; never fails. */
export type AdoptConversation = (roomId: string) => Promise<void>

export function makeAdoptConversation({
  roomManagement
}: Pick<Deps, 'roomManagement'>): AdoptConversation {
  return async roomId => {
    try {
      await roomManagement.saveConversationAdoption(roomId)
    } catch {
      // The open of the room never depends on it
    }
  }
}

/** The invitations the person answers: from another server (D556). */
export type FetchInvites = () => Promise<readonly RoomInvite[]>

export function makeFetchInvites({
  roomManagement
}: Pick<Deps, 'roomManagement'>): FetchInvites {
  return async () =>
    (await roomManagement.fetchInvites()).filter(
      invite => invite.isExternal && !invite.isIgnored
    )
}

/**
 * Every invitation of the own server (direct, group, space) is accepted at
 * once, so that the room shows as news and not as an invitation. Never from
 * someone the user ignores or blocked (D186), nor from another server, where
 * anyone could put the user in a room (D556). Returns how many were joined.
 */
export type AcceptInvites = () => Promise<number>

export function makeAcceptInvites({
  roomManagement
}: Pick<Deps, 'roomManagement'>): AcceptInvites {
  return async () => {
    const invites = (await roomManagement.fetchInvites()).filter(
      invite => !invite.isIgnored && !invite.isExternal
    )
    const results = await Promise.all(
      invites.map(invite =>
        roomManagement.saveInviteAnswer(invite.roomId, true)
      )
    )
    return results.filter(result => result.ok).length
  }
}

export type AnswerInvite = (
  roomId: string,
  accept: boolean,
  input: InputMethod
) => Promise<Result<RoomManagementError>>

export function makeAnswerInvite({
  roomManagement,
  analytics
}: Deps): AnswerInvite {
  return (roomId, accept, input) =>
    tracked(
      analytics,
      { name: 'invite_answered', accept, input },
      () => roomManagement.saveInviteAnswer(roomId, accept),
      errorCode => ({ name: 'invite_answer_failed', errorCode })
    )
}

/** Joins a room, through the servers its link names (`via`). */
export type JoinRoom = (
  roomIdOrAlias: string,
  input: InputMethod,
  via?: readonly string[]
) => Promise<Result<RoomManagementError>>

export function makeJoinRoom({ roomManagement, analytics }: Deps): JoinRoom {
  return (roomIdOrAlias, input, via) =>
    tracked(
      analytics,
      { name: 'room_joined', input },
      () => roomManagement.saveJoin(roomIdOrAlias, via),
      errorCode => ({ name: 'room_join_failed', errorCode })
    )
}

export type LeaveRoom = (
  roomId: string,
  input: InputMethod
) => Promise<Result<RoomManagementError>>

export function makeLeaveRoom({ roomManagement, analytics }: Deps): LeaveRoom {
  return (roomId, input) =>
    tracked(
      analytics,
      { name: 'room_left', roomId, input },
      () => roomManagement.saveLeave(roomId),
      errorCode => ({ name: 'room_leave_failed', roomId, errorCode })
    )
}

export type FetchArchive = () => Promise<readonly ArchivedRoom[]>

export function makeFetchArchive({
  roomManagement
}: Pick<Deps, 'roomManagement'>): FetchArchive {
  return () => roomManagement.fetchArchive()
}

export type ForgetRoom = (
  roomId: string,
  input: InputMethod
) => Promise<Result<RoomManagementError>>

export function makeForgetRoom({
  roomManagement,
  analytics
}: Deps): ForgetRoom {
  return (roomId, input) =>
    tracked(
      analytics,
      { name: 'room_forgotten', roomId, input },
      () => roomManagement.saveForget(roomId),
      errorCode => ({ name: 'room_forget_failed', roomId, errorCode })
    )
}

export type InviteMemberError = 'invalid_user' | RoomManagementError

export type InviteMember = (
  roomId: string,
  userId: string,
  input: InputMethod
) => Promise<Result<InviteMemberError>>

export function makeInviteMember({
  roomManagement,
  analytics
}: Deps): InviteMember {
  return (roomId, text, input) =>
    tracked(
      analytics,
      { name: 'member_invited', roomId, input },
      async (): Promise<Result<InviteMemberError>> => {
        const userId = parseMatrixUserId(text)
        return userId === null
          ? { ok: false, error: 'invalid_user' }
          : roomManagement.saveMemberInvite(roomId, userId)
      },
      errorCode => ({ name: 'member_invite_failed', roomId, errorCode })
    )
}

/**
 * What a new room gets once it exists: its picture and the people picked, all
 * at once, after the room opened. Says what failed, each already tracked.
 */
export type FinishNewRoom = (
  roomId: string,
  extras: { picture?: AttachmentUpload; userIds: readonly string[] },
  input: InputMethod
) => Promise<{ isPictureFailed: boolean; failedPeople: number }>

export function makeFinishNewRoom(deps: Deps): FinishNewRoom {
  const saveAvatar = makeSaveRoomAvatar(deps)
  const invite = makeInviteMember(deps)
  const isFailed = (r: PromiseSettledResult<Result<string>>): boolean =>
    r.status === 'rejected' || !r.value.ok
  return async (roomId, { picture, userIds }, input) => {
    const [avatar, ...people] = await Promise.allSettled([
      picture
        ? saveAvatar(roomId, picture, input)
        : Promise.resolve({ ok: true } as const),
      ...userIds.map(userId => invite(roomId, userId, input))
    ])
    return {
      isPictureFailed: isFailed(avatar),
      failedPeople: people.filter(isFailed).length
    }
  }
}

export type SetChannelSuggestions = (
  roomId: string,
  enabled: boolean,
  input: InputMethod
) => Promise<Result<RoomManagementError>>

/**
 * The switch of the suggestions of a channel (D74): the listener is a member
 * of the room (invited) or it is not (removed).
 */
export function makeSetChannelSuggestions({
  roomManagement,
  analytics,
  suggestionsUserId
}: Deps & { suggestionsUserId: string }): SetChannelSuggestions {
  return (roomId, enabled, input) =>
    tracked(
      analytics,
      enabled
        ? { name: 'channel_suggestions_enabled', roomId, input }
        : { name: 'channel_suggestions_disabled', roomId, input },
      async (): Promise<Result<RoomManagementError>> => {
        if (!enabled) {
          return roomManagement.saveMemberRemoval(roomId, suggestionsUserId)
        }
        // Not only a hidden switch: an encrypted room never gets it (D102)
        if (await roomManagement.fetchRoomEncryption(roomId)) {
          return { ok: false, error: 'encrypted' }
        }
        return roomManagement.saveMemberInvite(roomId, suggestionsUserId)
      },
      errorCode => ({
        name: 'channel_suggestions_toggle_failed',
        roomId,
        errorCode
      })
    )
}

export type SetChannelGifs = (
  roomId: string,
  enabled: boolean,
  input: InputMethod
) => Promise<Result<RoomManagementError>>

/** The switch of the GIFs of a channel, for its owner (D146). */
export function makeSetChannelGifs({
  roomManagement,
  analytics
}: Deps): SetChannelGifs {
  return (roomId, enabled, input) =>
    tracked(
      analytics,
      enabled
        ? { name: 'channel_gifs_enabled', roomId, input }
        : { name: 'channel_gifs_disabled', roomId, input },
      () => roomManagement.saveRoomGifs(roomId, enabled),
      errorCode => ({ name: 'channel_gifs_toggle_failed', roomId, errorCode })
    )
}

/** The switch « Members can add channels » of a space, for its owner (D952). */
export function makeSetMembersAddChannels({
  roomManagement,
  analytics
}: Deps): SetChannelGifs {
  return (spaceId, enabled, input) =>
    tracked(
      analytics,
      enabled
        ? { name: 'space_members_add_channels_enabled', spaceId, input }
        : { name: 'space_members_add_channels_disabled', spaceId, input },
      () => roomManagement.saveMembersAddChannels(spaceId, enabled),
      errorCode => ({
        name: 'space_members_add_channels_toggle_failed',
        spaceId,
        errorCode
      })
    )
}

export type SetChannelScribe = SetChannelGifs

/** The switch of the Scribe of an encrypted channel, for its owner (D215). */
export function makeSetChannelScribe({
  roomManagement,
  analytics
}: Deps): SetChannelScribe {
  return (roomId, enabled, input) =>
    tracked(
      analytics,
      enabled
        ? { name: 'channel_scribe_enabled', roomId, input }
        : { name: 'channel_scribe_disabled', roomId, input },
      () => roomManagement.saveRoomScribe(roomId, enabled),
      errorCode => ({ name: 'channel_scribe_toggle_failed', roomId, errorCode })
    )
}

export type EncryptRoom = (
  roomId: string,
  input: InputMethod
) => Promise<Result<RoomManagementError>>

/** Turns the encryption of a group or a direct conversation on, for good (D203). */
export function makeEncryptRoom({
  roomManagement,
  analytics,
  suggestionsUserId = null
}: Deps & { suggestionsUserId?: string | null }): EncryptRoom {
  return (roomId, input) =>
    tracked(
      analytics,
      { name: 'room_encryption_enabled', roomId, input },
      async (): Promise<Result<RoomManagementError>> => {
        const encrypted = await roomManagement.saveRoomEncryption(roomId)
        if (!encrypted.ok || suggestionsUserId === null) return encrypted
        // The listener cannot read an encrypted room: it leaves with the
        // clear text (D102)
        const members = await roomManagement.fetchMembers(roomId)
        return members.some(member => member.userId === suggestionsUserId)
          ? roomManagement.saveMemberRemoval(roomId, suggestionsUserId)
          : encrypted
      },
      errorCode => ({ name: 'room_encryption_failed', roomId, errorCode })
    )
}

export type SetChannelPublicPage = (
  roomId: string,
  enabled: boolean,
  input: InputMethod
) => Promise<Result<RoomManagementError>>

/** The switch of the public web page of a channel, for its owner (D178). */
export function makeSetChannelPublicPage({
  roomManagement,
  analytics
}: Deps): SetChannelPublicPage {
  return (roomId, enabled, input) =>
    tracked(
      analytics,
      enabled
        ? { name: 'channel_public_page_enabled', roomId, input }
        : { name: 'channel_public_page_disabled', roomId, input },
      () => roomManagement.saveRoomPublicPage(roomId, enabled),
      errorCode => ({
        name: 'channel_public_page_toggle_failed',
        roomId,
        errorCode
      })
    )
}

export type FetchRoomAccess = (roomId: string) => Promise<RoomAccess>

export function makeFetchRoomAccess({
  roomManagement
}: Pick<Deps, 'roomManagement'>): FetchRoomAccess {
  return roomId => roomManagement.fetchRoomAccess(roomId)
}

export type SaveRoomAccess = (
  roomId: string,
  change: { joinRule?: JoinRuleChoice; isListed?: boolean },
  input: InputMethod
) => Promise<Result<RoomManagementError>>

/**
 * Who can join an existing room and whether the room directory lists it,
 * from « Edit » (D516). Never public nor listed when encrypted (D187).
 */
export function makeSaveRoomAccess({
  roomManagement,
  analytics
}: Deps): SaveRoomAccess {
  return (roomId, change, input) =>
    tracked(
      analytics,
      {
        name: 'room_settings_saved',
        roomId,
        field: 'access',
        input,
        // The choice made, as chosen: what was left as it was is absent
        joinRule: change.joinRule,
        isListed: change.isListed
      },
      async (): Promise<Result<RoomManagementError>> => {
        if (
          (change.joinRule === 'public' || change.isListed === true) &&
          (await roomManagement.fetchRoomEncryption(roomId))
        ) {
          return { ok: false, error: 'encrypted' }
        }
        return roomManagement.saveRoomAccess(roomId, change)
      },
      errorCode => ({ name: 'room_settings_save_failed', roomId, errorCode })
    )
}

export type RemoveMember = (
  roomId: string,
  userId: string,
  input: InputMethod
) => Promise<Result<RoomManagementError>>

export function makeRemoveMember({
  roomManagement,
  analytics
}: Deps): RemoveMember {
  return (roomId, userId, input) =>
    tracked(
      analytics,
      { name: 'member_removed', roomId, input },
      () => roomManagement.saveMemberRemoval(roomId, userId),
      errorCode => ({ name: 'member_remove_failed', roomId, errorCode })
    )
}

export type ReportRoom = (
  roomId: string,
  reason: string,
  input: InputMethod
) => Promise<Result<RoomManagementError>>

/** Sends a room to the administrators of the homeserver, with a reason. */
export function makeReportRoom({
  roomManagement,
  analytics
}: Deps): ReportRoom {
  // The reason is content: only whether there is one
  return (roomId, reason, input) =>
    tracked(
      analytics,
      {
        name: 'room_reported',
        roomId,
        hasReason: reason.trim() !== '',
        input
      },
      () => roomManagement.saveRoomReport(roomId, reason.trim()),
      errorCode => ({ name: 'room_report_failed', roomId, errorCode })
    )
}

export type BanMember = (
  roomId: string,
  userId: string,
  input: InputMethod
) => Promise<Result<RoomManagementError>>

export function makeBanMember({ roomManagement, analytics }: Deps): BanMember {
  return (roomId, userId, input) =>
    tracked(
      analytics,
      { name: 'member_banned', roomId, input },
      () => roomManagement.saveMemberBan(roomId, userId),
      errorCode => ({ name: 'member_ban_failed', roomId, errorCode })
    )
}

export type UnbanMember = (
  roomId: string,
  userId: string,
  input: InputMethod
) => Promise<Result<RoomManagementError>>

export function makeUnbanMember({
  roomManagement,
  analytics
}: Deps): UnbanMember {
  return (roomId, userId, input) =>
    tracked(
      analytics,
      { name: 'member_unbanned', roomId, input },
      () => roomManagement.saveMemberUnban(roomId, userId),
      errorCode => ({ name: 'member_unban_failed', roomId, errorCode })
    )
}

/** Read-only: the level just below the one that posts; back: the default. */
export type SetMemberReadOnly = (
  roomId: string,
  userId: string,
  readOnly: boolean,
  permissions: Pick<RoomPermissions, 'readOnlyLevel' | 'defaultLevel'>,
  input: InputMethod
) => Promise<Result<RoomManagementError>>

export function makeSetMemberReadOnly({
  roomManagement,
  analytics
}: Deps): SetMemberReadOnly {
  return (roomId, userId, readOnly, permissions, input) =>
    tracked(
      analytics,
      { name: 'member_read_only_changed', roomId, readOnly, input },
      () =>
        roomManagement.saveMemberLevel(
          roomId,
          userId,
          readOnly ? permissions.readOnlyLevel : permissions.defaultLevel
        ),
      errorCode => ({
        name: 'member_read_only_change_failed',
        roomId,
        errorCode
      })
    )
}

export type TransferOwnership = (
  roomId: string,
  userId: string,
  input: InputMethod
) => Promise<Result<RoomManagementError>>

export function makeTransferOwnership({
  roomManagement,
  analytics
}: Deps): TransferOwnership {
  return (roomId, userId, input) =>
    tracked(
      analytics,
      { name: 'ownership_transferred', roomId, input },
      () => roomManagement.saveOwnershipTransfer(roomId, userId),
      errorCode => ({ name: 'ownership_transfer_failed', roomId, errorCode })
    )
}

export type FetchBannedMembers = (
  roomId: string
) => Promise<readonly RoomMemberDetail[]>

export function makeFetchBannedMembers({
  roomManagement
}: Pick<Deps, 'roomManagement'>): FetchBannedMembers {
  return roomId => roomManagement.fetchBannedMembers(roomId)
}

export type SetMemberRole = (
  roomId: string,
  userId: string,
  role: MemberRole,
  input: InputMethod
) => Promise<Result<RoomManagementError>>

export function makeSetMemberRole({
  roomManagement,
  analytics
}: Deps): SetMemberRole {
  return (roomId, userId, role, input) =>
    tracked(
      analytics,
      { name: 'member_role_changed', roomId, role, input },
      () =>
        roomManagement.saveMemberLevel(
          roomId,
          userId,
          role === 'member' ? null : levelOfRole(role)
        ),
      errorCode => ({ name: 'member_role_change_failed', roomId, errorCode })
    )
}

export type FetchMembers = (
  roomId: string,
  options?: MembersOptions
) => Promise<readonly RoomMemberDetail[]>

export function makeFetchMembers({
  roomManagement
}: Pick<Deps, 'roomManagement'>): FetchMembers {
  return (roomId, options) => roomManagement.fetchMembers(roomId, options)
}

export type FetchActionLevels = (roomId: string) => Promise<ActionLevels>

export function makeFetchActionLevels({
  roomManagement
}: Pick<Deps, 'roomManagement'>): FetchActionLevels {
  return roomId => roomManagement.fetchActionLevels(roomId)
}

export type FetchPermissions = (roomId: string) => Promise<RoomPermissions>

export function makeFetchPermissions({
  roomManagement
}: Pick<Deps, 'roomManagement'>): FetchPermissions {
  return roomId => roomManagement.fetchPermissions(roomId)
}

export type SaveRoomSettingsError =
  'empty_name' | 'name_too_long' | RoomManagementError

export type SaveRoomSettings = (
  roomId: string,
  settings: { name?: string; topic?: string },
  input: InputMethod
) => Promise<Result<SaveRoomSettingsError>>

export function makeSaveRoomSettings({
  roomManagement,
  analytics
}: Deps): SaveRoomSettings {
  return (roomId, settings, input) =>
    tracked(
      analytics,
      {
        name: 'room_settings_saved',
        roomId,
        field: settings.name === undefined ? 'topic' : 'name',
        input
      },
      async (): Promise<Result<SaveRoomSettingsError>> => {
        if (settings.name === undefined) {
          return roomManagement.saveRoomSettings(roomId, {
            topic: settings.topic?.trim() ?? ''
          })
        }
        const name = nonBlank(settings.name)
        if (name === null) return { ok: false, error: 'empty_name' }
        return isNameTooLong(name)
          ? { ok: false, error: 'name_too_long' }
          : roomManagement.saveRoomSettings(roomId, { name })
      },
      errorCode => ({ name: 'room_settings_save_failed', roomId, errorCode })
    )
}

export type SaveRoomAvatarError = 'not_an_image' | RoomManagementError

export type SaveRoomAvatar = (
  roomId: string,
  file: AttachmentUpload,
  input: InputMethod
) => Promise<Result<SaveRoomAvatarError>>

export function makeSaveRoomAvatar({
  roomManagement,
  analytics
}: Deps): SaveRoomAvatar {
  return (roomId, file, input) =>
    tracked(
      analytics,
      { name: 'room_settings_saved', roomId, field: 'avatar', input },
      async (): Promise<Result<SaveRoomAvatarError>> =>
        file.mimeType.startsWith('image/')
          ? roomManagement.saveRoomAvatar(roomId, file)
          : { ok: false, error: 'not_an_image' },
      errorCode => ({ name: 'room_settings_save_failed', roomId, errorCode })
    )
}

export type FetchSpaceChildren = (
  spaceId: string
) => Promise<readonly SpaceChild[]>

export function makeFetchSpaceChildren({
  roomManagement
}: Pick<Deps, 'roomManagement'>): FetchSpaceChildren {
  return spaceId => roomManagement.fetchSpaceChildren(spaceId)
}

/** The channels of the homeserver anyone may join, never the text searched. */
export type FetchPublicRooms = (term: string) => Promise<readonly PublicRoom[]>

export function makeFetchPublicRooms({
  roomManagement,
  analytics
}: Deps): FetchPublicRooms {
  return async term => {
    const rooms = await roomManagement.fetchPublicRooms(term.trim())
    analytics.track({
      name: 'public_rooms_searched',
      resultCount: rooms.length
    })
    return rooms
  }
}

/** A room by id or address, on any server: what its link shows (MSC3266). */
export type FetchRoomPreview = (
  roomIdOrAlias: string,
  via: readonly string[]
) => Promise<RoomPreview | null>

export function makeFetchRoomPreview({
  roomManagement
}: Pick<Deps, 'roomManagement'>): FetchRoomPreview {
  return (roomIdOrAlias, via) =>
    roomManagement.fetchRoomPreview(roomIdOrAlias, via)
}

/** Every room of the public directory, to browse what the user may join. */
export type FetchAllPublicRooms = () => Promise<readonly PublicRoom[]>

export function makeFetchAllPublicRooms({
  roomManagement,
  analytics
}: Deps): FetchAllPublicRooms {
  return async () => {
    const rooms = await roomManagement.fetchAllPublicRooms()
    analytics.track({ name: 'public_rooms_browsed', resultCount: rooms.length })
    return rooms
  }
}
