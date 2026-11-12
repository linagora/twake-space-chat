import {
  EventType,
  HistoryVisibility,
  JoinRule,
  KnownMembership,
  MatrixError,
  Method,
  Preset,
  RoomEvent,
  RoomType,
  Visibility,
  type ICreateRoomOpts,
  type RoomSummary,
  type MatrixClient,
  type Room
} from 'matrix-js-sdk'

import {
  type RoomManagement,
  type RoomManagementError
} from '@/application/ports/RoomManagement'
import { type AttachmentUpload } from '@/domain/attachment'
import {
  ARCHIVE_TYPE,
  CALL_MEMBER_TYPE,
  PAGE_STYLE_TYPE
} from '@/domain/extensions'
import { isRecord } from '@/domain/json'
import { type Result } from '@/domain/result'
import {
  GIFS_STATE_TYPE,
  SCRIBE_STATE_TYPE,
  PAGE_ROOM_TYPE,
  PUBLIC_PAGE_STATE_TYPE,
  VOICE_ROOM_TYPE
} from '@/domain/room'
import {
  readArchive,
  withArchived,
  type ArchivedRoom
} from '@/domain/roomArchive'
import {
  computeRole,
  ADMIN_LEVEL,
  MODERATOR_LEVEL,
  NO_ACTION_LEVELS,
  NO_PERMISSIONS,
  type ActionLevels,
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
  isOnOtherServer,
  type RoomMemberDetail,
  type RoomPermissions,
  type SpaceChild
} from '@/domain/roomManagement'

const ENCRYPTION_STATE = {
  type: EventType.RoomEncryption,
  state_key: '',
  content: { algorithm: 'm.megolm.v1.aes-sha2' as const }
}

const JOIN_RULES: Record<JoinRuleChoice, JoinRule> = {
  invite: JoinRule.Invite,
  knock: JoinRule.Knock,
  public: JoinRule.Public
}

/** What the homeserver answers for a room it cannot describe. */
const UNDESCRIBED = new Set([403, 404])

/** Rooms of the public directory shown for one search. */
const PUBLIC_ROOMS_LIMIT = 20

/** Rooms of the public directory asked per page, and at most, to browse it. */
const BROWSE_PAGE_SIZE = 100
const BROWSE_LIMIT = 1000

type DirectoryRoom = Awaited<
  ReturnType<MatrixClient['publicRooms']>
>['chunk'][number]

function toPublicRoom(room: DirectoryRoom | RoomSummary): PublicRoom {
  return {
    roomId: room.room_id,
    alias: room.canonical_alias ?? null,
    name: roomLabel(room),
    topic: room.topic ?? null,
    memberCount: room.num_joined_members,
    access: room.join_rule === JoinRule.Knock ? 'approval' : 'open',
    kind:
      room.room_type === RoomType.Space
        ? 'space'
        : String(room.room_type) === PAGE_ROOM_TYPE
          ? 'broadcast'
          : 'channel'
  }
}

/** The content of `m.room.power_levels`, empty when the room has none. */
function powerLevelsOf(room: Room): Record<string, unknown> {
  return (
    liveState(room)
      ?.getStateEvents(EventType.RoomPowerLevels, '')
      ?.getContent() ?? {}
  )
}

/** The `room_version` of `m.room.create`, « 1 » when it has none. */
function roomVersionOf(room: Room): string {
  const content = liveState(room)
    ?.getStateEvents(EventType.RoomCreate, '')
    ?.getContent()
  return String(content?.room_version ?? '1')
}

/** Room v12 (MSC4289) and later: the creators have unbounded power. */
export function hasCreators(version: string): boolean {
  return Number.parseInt(version, 10) >= 12 || version.includes('hydra')
}

/**
 * The levels after a transfer of ownership (D95): one `m.room.power_levels`
 * content that gives the target 100 and the owner 50, so the room never has
 * two owners nor none.
 */
export function ownershipTransferContent(
  content: Record<string, unknown>,
  ownerId: string,
  targetId: string
): Record<string, unknown> {
  const users: unknown = content.users
  return {
    ...content,
    users: {
      ...(typeof users === 'object' && users !== null ? users : {}),
      [targetId]: ADMIN_LEVEL,
      [ownerId]: MODERATOR_LEVEL
    }
  }
}

/** Creators of a room v12: they sit above every power level and are never banned. */
function creatorsOf(room: Room): Set<string> {
  const create = liveState(room)?.getStateEvents(EventType.RoomCreate, '')
  const content = create?.getContent()
  const isV12 = hasCreators(roomVersionOf(room))
  const extra: unknown = content?.additional_creators
  const sender = create?.getSender()
  return new Set(
    isV12
      ? [
          ...(sender ? [sender] : []),
          ...(Array.isArray(extra)
            ? extra.filter((id): id is string => typeof id === 'string')
            : [])
        ]
      : []
  )
}

/**
 * The servers to join a room through (`via`): the one of the alias or of a
 * room id before v12, then the server of the user. A room id of v12 has no
 * server part: the spec makes room ids opaque.
 */
/**
 * The servers to join a room through: those of its link, the one of its
 * address or older id, then this one. A room id has no server since room
 * version 12: only the link names one.
 */
function viaFor(
  id: string,
  ownServer: string | null,
  linked: readonly string[] = []
): string[] {
  const colon = id.indexOf(':')
  const named = colon === -1 ? null : id.slice(colon + 1)
  return [
    ...new Set([...linked, named, ownServer].filter(server => server !== null))
  ]
}

function toError(error: unknown): RoomManagementError {
  if (error instanceof MatrixError) {
    // The address of a new Broadcast belongs to another room
    if (error.errcode === 'M_ROOM_IN_USE') return 'address_taken'
    if (error.httpStatus === 403) return 'forbidden'
    if (error.httpStatus === 404) return 'not_found'
  }
  return 'request_failed'
}

async function attempt(
  run: () => Promise<unknown>
): Promise<Result<RoomManagementError>> {
  try {
    await run()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: toError(error) }
  }
}

import {
  ASSISTANT_CONSENT_TYPE,
  ASSISTANT_REQUEST_TYPE,
  buildAnswerContent,
  readAnswers,
  type StoredAnswer
} from './assistantConsent'
import { BOT_COMMANDS_TYPES, isBotMember } from './botCommands'
import { liveState } from './liveState'
import { roomLabel, toPerson } from './members'
import { POLL_RESPONSE } from './polls'
import { readPowerLevel } from './powerLevels'
import { readRoomAvatar } from './readMessages'
import {
  addDirectRoom,
  readDirectFromInvites,
  readDirectRooms
} from './roomFlags'
import { orderSpaceChildren } from './spaceChildrenOrder'
import { THREAD_RESOLVED } from './threadResolved'

/**
 * The bridge of Twake Space (ToM-Bridge) names its Matrix spaces and their
 * General rooms `#twake-space-<space id>[-general]`, an alias namespace
 * only it may hold (its appservice registration).
 */
const SPACE_ALIAS_PREFIX = '#twake-space-'

export function isSpaceManaged(alias: string | null): boolean {
  return alias?.startsWith(SPACE_ALIAS_PREFIX) === true
}

/**
 * The account of the bridge in a room it holds, no person: the creator of
 * the room, as each deployment names it (`matrixadmin` on some). Null in any
 * other room.
 */
export function spaceBridgeOf(room: Room): string | null {
  if (!isSpaceManaged(room.getCanonicalAlias())) return null
  const create = liveState(room)?.getStateEvents(EventType.RoomCreate, '')
  return create?.getSender() ?? null
}

/**
 * The options of `createRoom` for a new room (DECISION.md D17): a channel
 * and a space are in the clear unless the creator asks (D187).
 */
export function buildCreateRoomOptions(
  room: NewRoom,
  /** The server of the creator, a `via` of the space. */
  ownServer: string | null = null
): ICreateRoomOpts {
  // A Broadcast is never in a space (D90)
  const page = room.kind === 'page' ? room.page : undefined
  const parent = page ? null : room.parentSpaceId
  const isOpenPage = page?.access === 'open'
  const isPublic = room.isPublic === true || isOpenPage
  // A Broadcast on approval is in the directory too: found, then asked for
  // A public room is never encrypted (D187)
  const isEncrypted = room.isEncrypted === true && !isPublic
  const isListed = isPublic || page?.access === 'approval'
  return {
    name: room.name,
    ...(room.topic === '' ? {} : { topic: room.topic }),
    // Public: anyone may join, and the directory lists it (D42)
    preset: isPublic ? Preset.PublicChat : Preset.PrivateChat,
    ...(isListed ? { visibility: Visibility.Public } : {}),
    // The address of its public page, `/b/<slug>` (D90)
    ...(isOpenPage ? { room_alias_name: page.slug } : {}),
    ...(room.kind === 'space'
      ? { creation_content: { type: RoomType.Space } }
      : room.kind === 'voice'
        ? { creation_content: { type: VOICE_ROOM_TYPE } }
        : page
          ? { creation_content: { type: PAGE_ROOM_TYPE } }
          : {}),
    power_level_content_override: {
      ...(room.kind === 'broadcast' || page
        ? { events_default: MODERATOR_LEVEL }
        : {}),
      // Everyone may join a call: the call membership is a state event,
      // which the default power levels keep to moderators (phase 7). A bot
      // invited to the room announces its commands the same way (MSC4332)
      events: {
        [CALL_MEMBER_TYPE]: 0,
        ...Object.fromEntries(BOT_COMMANDS_TYPES.map(type => [type, 0])),
        // Every member votes, in a broadcast channel too (D54); the clear
        // channel lets the server see the type
        [POLL_RESPONSE]: 0,
        'm.poll.response': 0,
        // Any member marks a thread resolved (D56)
        [THREAD_RESOLVED]: 0,
        // Any member answers a request to bring an assistant in (D142)
        [ASSISTANT_CONSENT_TYPE]: 0,
        // Only an owner publishes the room on the web (D178)
        [PUBLIC_PAGE_STATE_TYPE]: ADMIN_LEVEL,
        // Followers react when the Broadcast lets them (D90)
        ...(page?.allowsReactions ? { [EventType.Reaction]: 0 } : {})
      }
    },
    initial_state: [
      ...(isEncrypted ? [ENCRYPTION_STATE] : []),
      // Its history is read by anyone, the public page too (D90); never
      // for a channel, which `public_chat` leaves to its members
      ...(isOpenPage
        ? [
            {
              type: EventType.RoomHistoryVisibility,
              state_key: '',
              content: { history_visibility: 'world_readable' }
            },
            // The creator chose a public page (D178)
            {
              type: PUBLIC_PAGE_STATE_TYPE,
              state_key: '',
              content: { enabled: true }
            }
          ]
        : []),
      ...(page?.access === 'approval'
        ? [
            {
              type: EventType.RoomJoinRules,
              state_key: '',
              content: { join_rule: 'knock' }
            }
          ]
        : []),
      ...(parent
        ? [
            {
              type: EventType.SpaceParent,
              state_key: parent,
              content: {
                via: viaFor(parent, ownServer),
                canonical: true
              }
            }
          ]
        : []),
      // Any member of the space may join, without an invitation
      ...(parent && !isPublic
        ? [
            {
              type: EventType.RoomJoinRules,
              state_key: '',
              content: {
                join_rule: 'restricted',
                allow: [{ type: 'm.room_membership', room_id: parent }]
              }
            }
          ]
        : [])
    ]
  }
}

export class MatrixRoomManagement implements RoomManagement {
  readonly #client: MatrixClient

  constructor(client: MatrixClient) {
    this.#client = client
    // Kicked or banned: the sync reports it, the app did not leave
    client.on(RoomEvent.MyMembership, (room, membership, previous) => {
      if (
        previous === (KnownMembership.Join as string) &&
        (membership === (KnownMembership.Leave as string) ||
          membership === (KnownMembership.Ban as string))
      ) {
        void this.#archive(room.roomId, {
          ...this.#describe(room),
          ...(membership === (KnownMembership.Ban as string)
            ? { ban: this.#banOf(room) }
            : {})
        })
      }
    })
  }

  /** Who banned the user and why, from their own membership event. */
  #banOf(room: Room): NonNullable<ArchivedRoom['ban']> {
    const event = room.getMember(this.#userId())?.events.member
    const content = event?.getContent()
    const isBan = content?.membership === (KnownMembership.Ban as string)
    const sender = isBan ? event?.getSender() : undefined
    const reason: unknown = content?.reason
    return {
      by: sender ? (room.getMember(sender)?.name ?? sender) : null,
      reason: isBan && typeof reason === 'string' && reason ? reason : null
    }
  }

  #describe(room: Room): Omit<ArchivedRoom, 'roomId'> {
    return {
      name: room.name,
      isDirect: Object.values(readDirectRooms(this.#client)).some(ids =>
        ids.includes(room.roomId)
      ),
      leftAt: Date.now(),
      avatarUrl: readRoomAvatar(room)
    }
  }

  /** One change at a time: each reads the list the last one wrote. */
  #archiveQueue: Promise<unknown> = Promise.resolve()

  #archive(
    roomId: string,
    room: Omit<ArchivedRoom, 'roomId'> | null
  ): Promise<boolean> {
    const done = this.#archiveQueue.then(async () => {
      try {
        const rooms = readArchive(this.#readArchive())
        await this.#client.setAccountData(ARCHIVE_TYPE, {
          rooms: withArchived(rooms, roomId, room)
        })
        return true
      } catch {
        // The archive is a convenience: never fail a leave over it
        return false
      }
    })
    this.#archiveQueue = done
    return done
  }

  #readArchive(): unknown {
    return this.#client.getAccountData(ARCHIVE_TYPE)?.getContent()
  }

  fetchArchive(): Promise<readonly ArchivedRoom[]> {
    return Promise.resolve(readArchive(this.#readArchive()))
  }

  async saveForget(roomId: string): Promise<Result<RoomManagementError>> {
    const result = await attempt(() => this.#client.forget(roomId))
    // Not found: forgotten elsewhere, the row goes all the same
    if (!result.ok && result.error !== 'not_found') return result
    // A row that stays would look like a forget that did nothing
    return (await this.#archive(roomId, null))
      ? { ok: true }
      : { ok: false, error: 'request_failed' }
  }

  #userId(): string {
    return this.#client.getUserId() ?? ''
  }

  async saveRoom(
    room: NewRoom
  ): Promise<CreateRoomResult<RoomManagementError>> {
    const parent = room.parentSpaceId
    // A space not synced yet (just created) is checked by the server alone
    if (
      parent &&
      this.#client.getRoom(parent) &&
      !(await this.fetchPermissions(parent)).canAddChildren
    ) {
      return { ok: false, error: 'forbidden' }
    }
    try {
      const { room_id: roomId } = await this.#client.createRoom(
        buildCreateRoomOptions(room, this.#client.getDomain())
      )
      if (parent) {
        try {
          await this.#client.sendStateEvent(
            parent,
            EventType.SpaceChild,
            {
              via: viaFor(roomId, this.#client.getDomain()),
              ...(room.isSuggested ? { suggested: true } : {})
            },
            roomId
          )
        } catch (error) {
          // Never leave a room outside the space it was made for
          await this.#client.leave(roomId).catch(() => undefined)
          await this.#client.forget(roomId).catch(() => undefined)
          throw error
        }
      }
      return { ok: true, roomId }
    } catch (error) {
      return { ok: false, error: toError(error) }
    }
  }

  /**
   * The direct room with this user the user is in, the latest one first:
   * `present` when the other joined it, is invited, or is not loaded yet
   * ($LAZY: a person who sent nothing lately) while the room counts two
   * people; else gone (they left, or their leave is out of the sync). Null
   * when the user is in none.
   */
  #existingDirectRoom(
    userId: string
  ): { roomId: string; isPeerGone: boolean } | null {
    const direct: Record<string, string[] | undefined> = readDirectRooms(
      this.#client
    )
    // Rooms made by an is_direct invitation count too: m.direct may lack them
    const invited = [...readDirectFromInvites(this.#client)]
      .filter(([, peer]) => peer === userId)
      .map(([roomId]) => roomId)
    const mine = [...new Set([...(direct[userId] ?? []), ...invited])]
      .map(roomId => this.#client.getRoom(roomId))
      .filter(room => room?.getMyMembership() === KnownMembership.Join)
    const present = mine.filter(room => {
      const other = room?.getMember(userId)?.membership
      return (
        other === KnownMembership.Join ||
        other === KnownMembership.Invite ||
        (other === undefined &&
          (room?.getInvitedAndJoinedMemberCount() ?? 0) >= 2)
      )
    })
    const room = present.at(-1) ?? mine.at(-1)
    return room
      ? { roomId: room.roomId, isPeerGone: present.length === 0 }
      : null
  }

  fetchDirectRoomId(userId: string): Promise<string | null> {
    const existing = this.#existingDirectRoom(userId)
    return Promise.resolve(
      existing && !existing.isPeerGone ? existing.roomId : null
    )
  }

  async saveDirectRoom(
    userId: string,
    options: { isEncrypted?: boolean } = {}
  ): Promise<CreateRoomResult<RoomManagementError>> {
    const existing = this.#existingDirectRoom(userId)
    if (existing && !existing.isPeerGone) {
      return { ok: true, roomId: existing.roomId }
    }
    // They left (an assistant does on /delete): asked back into the same
    // room, never a second one beside it (D357). A new room only when the
    // invitation fails
    if (existing) {
      const back = await attempt(() =>
        this.#client.invite(existing.roomId, userId)
      )
      if (back.ok) {
        // Read as theirs again by every client, if m.direct lacked it
        await this.#rememberDirect(userId, existing.roomId).catch(
          () => undefined
        )
        return { ok: true, roomId: existing.roomId }
      }
    }
    // Synapse makes the room before it invites, then waits minutes on a
    // server that does not answer: ask for their profile first (bounded by
    // the server), and make no room for an account nobody holds
    const unknown = await this.#findUnknownUser(userId)
    if (unknown) return { ok: false, error: unknown }
    try {
      const { room_id: roomId } = await this.#client.createRoom({
        is_direct: true,
        invite: [userId],
        preset: Preset.TrustedPrivateChat,
        power_level_content_override: { events: { [CALL_MEMBER_TYPE]: 0 } },
        // In the clear unless asked; turned on later from its info (D203)
        initial_state: options.isEncrypted === true ? [ENCRYPTION_STATE] : []
      })
      await this.#rememberDirect(userId, roomId)
      return { ok: true, roomId }
    } catch (error) {
      return { ok: false, error: toError(error) }
    }
  }

  /** Null when the account answers, or hides its profile (403). */
  async #findUnknownUser(userId: string): Promise<RoomManagementError | null> {
    try {
      await this.#client.getProfileInfo(userId)
      return null
    } catch (error) {
      if (!(error instanceof MatrixError)) return 'request_failed'
      // 404: no such account; 5xx: its server cannot be reached
      return error.httpStatus === 404 || (error.httpStatus ?? 0) >= 500
        ? 'unknown_user'
        : null
    }
  }

  fetchInvites(): Promise<readonly RoomInvite[]> {
    const userId = this.#userId()
    return Promise.resolve(
      this.#client
        .getRooms()
        .filter(room => room.getMyMembership() === 'invite')
        .map(room => {
          const own = room.getMember(userId)?.events.member
          const inviterId = own?.getSender() ?? null
          return {
            roomId: room.roomId,
            name: room.name,
            inviterId,
            isExternal: isOnOtherServer(inviterId, userId),
            isSpace: room.isSpaceRoom(),
            isDirect: own?.getContent().is_direct === true,
            isIgnored: inviterId ? this.#client.isUserIgnored(inviterId) : false
          }
        })
    )
  }

  /** m.direct: how every client knows the room is a conversation with them */
  #rememberDirect(userId: string, roomId: string): Promise<void> {
    return addDirectRoom(this.#client, userId, roomId)
  }

  saveInviteAnswer(
    roomId: string,
    accept: boolean
  ): Promise<Result<RoomManagementError>> {
    if (!accept) return attempt(() => this.#client.leave(roomId))
    // An invitation to a direct room: the invitee writes m.direct too, as the
    // inviter did, or the room reads as a group of two
    const invite = this.#client.getRoom(roomId)?.getMember(this.#userId())
      ?.events.member
    const inviterId =
      invite?.getContent().is_direct === true ? invite.getSender() : undefined
    return attempt(async () => {
      await this.#client.joinRoom(roomId)
      // Joined all the same: the list only shows it as a group
      if (inviterId)
        await this.#rememberDirect(inviterId, roomId).catch(() => undefined)
    })
  }

  async saveJoin(
    roomIdOrAlias: string,
    via: readonly string[] = []
  ): Promise<Result<RoomManagementError>> {
    const result = await attempt(() =>
      this.#client
        .joinRoom(roomIdOrAlias, {
          viaServers: viaFor(roomIdOrAlias, this.#client.getDomain(), via)
        })
        .catch((error: unknown) => {
          // Synapse answers 502 « Failed to make_join » for a room nobody is
          // left in: there is no one to join it through
          throw error instanceof MatrixError && error.httpStatus === 502
            ? new MatrixError({ errcode: 'M_NOT_FOUND' }, 404)
            : error
        })
    )
    // Back in: no longer archived (a no-op when it never was)
    if (result.ok && readArchive(this.#readArchive()).length > 0) {
      await this.#archive(roomIdOrAlias, null)
    }
    return result
  }

  async saveLeave(roomId: string): Promise<Result<RoomManagementError>> {
    const room = this.#client.getRoom(roomId)
    const described = room ? this.#describe(room) : null
    const result = await attempt(() => this.#client.leave(roomId))
    if (result.ok && described) await this.#archive(roomId, described)
    return result
  }

  async saveMemberInvite(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>> {
    // An invitation waits minutes on a server that does not answer, as a
    // new direct room does: the profile first
    const unknown = await this.#findUnknownUser(userId)
    if (unknown) return { ok: false, error: unknown }
    return attempt(() => this.#client.invite(roomId, userId)).then(result => {
      if (result.ok || result.error !== 'forbidden') return result
      // Synapse refuses both with 403: say which, as the user can act on it
      const membership = this.#client
        .getRoom(roomId)
        ?.getMember(userId)?.membership
      if (membership === KnownMembership.Ban)
        return { ok: false, error: 'banned' }
      if (membership === KnownMembership.Join)
        return { ok: false, error: 'already_member' }
      return result
    })
  }

  saveMemberRemoval(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>> {
    return attempt(() => this.#client.kick(roomId, userId))
  }

  saveRoomGifs(
    roomId: string,
    enabled: boolean
  ): Promise<Result<RoomManagementError>> {
    return attempt(async () => {
      await this.#client.sendStateEvent(
        roomId,
        GIFS_STATE_TYPE,
        { enabled },
        ''
      )
    })
  }

  fetchRoomEncryption(roomId: string): Promise<boolean> {
    return Promise.resolve(
      this.#client.getRoom(roomId)?.hasEncryptionStateEvent() ?? false
    )
  }

  saveRoomScribe(
    roomId: string,
    enabled: boolean
  ): Promise<Result<RoomManagementError>> {
    return attempt(async () => {
      await this.#client.sendStateEvent(
        roomId,
        SCRIBE_STATE_TYPE,
        { enabled },
        ''
      )
    })
  }

  saveRoomEncryption(roomId: string): Promise<Result<RoomManagementError>> {
    return attempt(async () => {
      await this.#client.sendStateEvent(
        roomId,
        EventType.RoomEncryption,
        ENCRYPTION_STATE.content,
        ''
      )
    })
  }

  saveRoomPublicPage(
    roomId: string,
    enabled: boolean
  ): Promise<Result<RoomManagementError>> {
    const visibility = enabled ? Visibility.Public : Visibility.Private
    // The page and the room directory go together (D388). Turned on, the room
    // is listed first; turned off, the page goes first: a failure halfway
    // never leaves a page on a room out of the directory
    return attempt(async () => {
      if (enabled) {
        await this.#client.setRoomDirectoryVisibility(roomId, visibility)
      }
      await this.#client.sendStateEvent(
        roomId,
        PUBLIC_PAGE_STATE_TYPE,
        { enabled },
        ''
      )
      if (!enabled) {
        await this.#client.setRoomDirectoryVisibility(roomId, visibility)
      }
    })
  }

  async fetchRoomAccess(roomId: string): Promise<RoomAccess> {
    const rule = this.#client.getRoom(roomId)?.getJoinRule()
    // A directory that cannot be read counts as not listing the room
    const visibility = await this.#client
      .getRoomDirectoryVisibility(roomId)
      // eslint-disable-next-line no-restricted-syntax -- expected: an unreadable directory shows the room as not listed
      .catch(() => ({ visibility: Visibility.Private }))
    return {
      joinRule:
        rule === JoinRule.Invite
          ? 'invite'
          : rule === JoinRule.Knock
            ? 'knock'
            : rule === JoinRule.Public
              ? 'public'
              : 'other',
      isListed: visibility.visibility === Visibility.Public
    }
  }

  saveRoomAccess(
    roomId: string,
    change: { joinRule?: JoinRuleChoice; isListed?: boolean }
  ): Promise<Result<RoomManagementError>> {
    // The rule first, then the listing: a room is never listed under a rule
    // that was refused (D516)
    return attempt(async () => {
      if (change.joinRule !== undefined) {
        await this.#client.sendStateEvent(
          roomId,
          EventType.RoomJoinRules,
          { join_rule: JOIN_RULES[change.joinRule] },
          ''
        )
      }
      if (change.isListed !== undefined) {
        await this.#client.setRoomDirectoryVisibility(
          roomId,
          change.isListed ? Visibility.Public : Visibility.Private
        )
      }
    })
  }

  saveRoomReport(
    roomId: string,
    reason: string
  ): Promise<Result<RoomManagementError>> {
    return attempt(() => this.#client.reportRoom(roomId, reason))
  }

  saveMemberBan(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>> {
    return attempt(() => this.#client.ban(roomId, userId))
  }

  saveMemberUnban(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>> {
    return attempt(() => this.#client.unban(roomId, userId))
  }

  saveMemberLevel(
    roomId: string,
    userId: string,
    powerLevel: number | null
  ): Promise<Result<RoomManagementError>> {
    // The SDK types the level as number | undefined but deletes the entry on null
    return attempt(() =>
      this.#client.setPowerLevel(roomId, userId, powerLevel ?? undefined)
    )
  }

  saveOwnershipTransfer(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>> {
    const room = this.#client.getRoom(roomId)
    if (!room) return Promise.resolve({ ok: false, error: 'not_found' })
    return attempt(() =>
      this.#client.sendStateEvent(
        roomId,
        EventType.RoomPowerLevels,
        ownershipTransferContent(powerLevelsOf(room), this.#userId(), userId),
        ''
      )
    )
  }

  async fetchMembers(roomId: string): Promise<readonly RoomMemberDetail[]> {
    const room = this.#client.getRoom(roomId)
    if (!room) return []
    // Sliding sync loads members lazily: the list needs the full one
    await room.loadMembersIfNeeded().catch(() => undefined)
    const eventsDefault = readPowerLevel(powerLevelsOf(room), 'events_default')
    const creators = creatorsOf(room)
    const bridge = spaceBridgeOf(room)
    return room
      .getMembers()
      .filter(
        member =>
          member.userId !== bridge &&
          (member.membership === KnownMembership.Join ||
            member.membership === KnownMembership.Invite)
      )
      .map(member => ({
        ...toPerson(member),
        powerLevel: member.powerLevel,
        role: computeRole(member.powerLevel),
        isInvited: member.membership === KnownMembership.Invite,
        isBot: isBotMember(room, member.userId),
        isReadOnly: member.powerLevel < eventsDefault,
        isCreator: creators.has(member.userId)
      }))
      .sort(
        (a, b) => b.powerLevel - a.powerLevel || a.name.localeCompare(b.name)
      )
  }

  async fetchBannedMembers(
    roomId: string
  ): Promise<readonly RoomMemberDetail[]> {
    const room = this.#client.getRoom(roomId)
    if (!room) return []
    await room.loadMembersIfNeeded().catch(() => undefined)
    const eventsDefault = readPowerLevel(powerLevelsOf(room), 'events_default')
    const creators = creatorsOf(room)
    return room
      .getMembers()
      .filter(member => member.membership === KnownMembership.Ban)
      .map(member => ({
        ...toPerson(member),
        powerLevel: member.powerLevel,
        role: computeRole(member.powerLevel),
        isInvited: false,
        isBot: false,
        isReadOnly: member.powerLevel < eventsDefault,
        isCreator: creators.has(member.userId)
      }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  fetchActionLevels(roomId: string): Promise<ActionLevels> {
    const room = this.#client.getRoom(roomId)
    if (!room) return Promise.resolve(NO_ACTION_LEVELS)
    const levels = powerLevelsOf(room)
    // Absent keys: the defaults of the Matrix spec (50)
    const named = (key: string): number =>
      typeof levels[key] === 'number' ? levels[key] : 50
    const state = (type: string): number => {
      const level = isRecord(levels.events) ? levels.events[type] : undefined
      return typeof level === 'number' ? level : named('state_default')
    }
    return Promise.resolve({
      removeMember: named('kick'),
      deleteMessages: named('redact'),
      pinMessage: state(EventType.RoomPinnedEvents),
      startCall: state(CALL_MEMBER_TYPE),
      changeName: state(EventType.RoomName),
      changeDescription: state(EventType.RoomTopic),
      changeAvatar: state(EventType.RoomAvatar),
      changeHistory: state(EventType.RoomHistoryVisibility),
      assignRoles: state(EventType.RoomPowerLevels)
    })
  }

  fetchPermissions(roomId: string): Promise<RoomPermissions> {
    const room = this.#client.getRoom(roomId)
    const state = liveState(room)
    if (!room || !state) return Promise.resolve(NO_PERMISSIONS)
    const userId = this.#userId()
    const level = room.getMember(userId)?.powerLevel ?? 0
    const isManagedBySpace = isSpaceManaged(room.getCanonicalAlias())
    return Promise.resolve({
      canInvite: !isManagedBySpace && room.canInvite(userId),
      canRemove:
        !isManagedBySpace && state.hasSufficientPowerLevelFor('kick', level),
      canBan:
        !isManagedBySpace && state.hasSufficientPowerLevelFor('ban', level),
      canSetLevels: state.maySendStateEvent(EventType.RoomPowerLevels, userId),
      canRedact: state.hasSufficientPowerLevelFor('redact', level),
      readOnlyLevel: readPowerLevel(powerLevelsOf(room), 'events_default') - 1,
      defaultLevel: readPowerLevel(powerLevelsOf(room), 'users_default'),
      canEditSettings: state.maySendStateEvent(EventType.RoomName, userId),
      // Encrypted or public, never both (D187, D203); a space holds rooms
      canEncrypt:
        !room.isSpaceRoom() &&
        state.maySendStateEvent(EventType.RoomEncryption, userId) &&
        room.getJoinRule() !== JoinRule.Public &&
        room.getHistoryVisibility() !== HistoryVisibility.WorldReadable,
      canSetJoinRules: state.maySendStateEvent(EventType.RoomJoinRules, userId),
      canAddChildren:
        room.isSpaceRoom() &&
        state.maySendStateEvent(EventType.SpaceChild, userId),
      ownPowerLevel: level,
      canMentionEveryone: state.mayTriggerNotifOfType('room', userId),
      isManagedBySpace,
      canTransferOwnership:
        !isManagedBySpace &&
        !hasCreators(roomVersionOf(room)) &&
        level >= ADMIN_LEVEL &&
        room
          .getMembers()
          .filter(
            member =>
              member.membership === KnownMembership.Join &&
              member.powerLevel >= ADMIN_LEVEL
          ).length === 1,
      // From v12 the creators are owners for good: one more, never in their place
      canAddOwner:
        !isManagedBySpace &&
        hasCreators(roomVersionOf(room)) &&
        level >= ADMIN_LEVEL &&
        state.maySendStateEvent(EventType.RoomPowerLevels, userId)
    })
  }

  saveRoomSettings(
    roomId: string,
    settings: { name?: string; topic?: string }
  ): Promise<Result<RoomManagementError>> {
    return attempt(async () => {
      if (settings.name !== undefined) {
        await this.#client.setRoomName(roomId, settings.name)
      }
      if (settings.topic !== undefined) {
        await this.#client.setRoomTopic(roomId, settings.topic)
      }
    })
  }

  saveRoomSpace(
    roomId: string,
    spaceId: string | null
  ): Promise<Result<RoomManagementError>> {
    return attempt(async () => {
      const former = (
        liveState(this.#client.getRoom(roomId))?.getStateEvents(
          EventType.SpaceParent
        ) ?? []
      ).flatMap(e => {
        const key = e.getStateKey()
        return key && Object.keys(e.getContent()).length > 0 ? [key] : []
      })
      if (spaceId !== null && former.includes(spaceId)) return
      const send = (
        target: string,
        type: EventType.SpaceChild | EventType.SpaceParent,
        content: object,
        key: string
      ): Promise<unknown> =>
        this.#client.sendStateEvent(target, type, content, key)
      if (spaceId !== null) {
        const via = viaFor(spaceId, this.#client.getDomain())
        await send(spaceId, EventType.SpaceChild, { via }, roomId)
        await send(
          roomId,
          EventType.SpaceParent,
          { via, canonical: true },
          spaceId
        )
      }
      for (const old of former.filter(id => id !== spaceId)) {
        await send(old, EventType.SpaceChild, {}, roomId)
        await send(roomId, EventType.SpaceParent, {}, old)
      }
    })
  }

  saveRoomAvatar(
    roomId: string,
    file: AttachmentUpload
  ): Promise<Result<RoomManagementError>> {
    return attempt(async () => {
      const { content_uri: url } = await this.#client.uploadContent(
        new Blob([new Uint8Array(file.data)], { type: file.mimeType }),
        { type: file.mimeType, name: file.name }
      )
      await this.#client.sendStateEvent(
        roomId,
        EventType.RoomAvatar,
        { url },
        ''
      )
    })
  }

  saveKnock(roomIdOrAlias: string): Promise<Result<RoomManagementError>> {
    return attempt(() =>
      this.#client.knockRoom(roomIdOrAlias, {
        viaServers: viaFor(roomIdOrAlias, this.#client.getDomain())
      })
    )
  }

  async fetchFollowRequests(roomId: string): Promise<readonly FollowRequest[]> {
    const room = this.#client.getRoom(roomId)
    if (!room) return []
    await room.loadMembersIfNeeded().catch(() => undefined)
    return room
      .getMembers()
      .filter(member => member.membership === KnownMembership.Knock)
      .map(member => {
        const person = toPerson(member)
        return {
          userId: person.userId,
          name: person.name,
          avatarUrl: person.avatarUrl
        }
      })
  }

  fetchPageStyle(roomId: string): Promise<PageStyle> {
    const content: Record<string, unknown> =
      liveState(this.#client.getRoom(roomId))
        ?.getStateEvents(PAGE_STYLE_TYPE, '')
        ?.getContent() ?? {}
    return Promise.resolve({
      coverUrl:
        typeof content.cover_url === 'string' ? content.cover_url : null,
      accentColor:
        typeof content.accent_color === 'string' ? content.accent_color : null
    })
  }

  saveAssistantRequest(
    roomId: string,
    assistantId: string,
    requested: boolean
  ): Promise<Result<RoomManagementError>> {
    return attempt(async () => {
      // Every other member must be able to answer, in a room opened before
      // that right was given to all (D142)
      const room = this.#client.getRoom(roomId)
      const levels = room ? powerLevelsOf(room) : {}
      const events = (levels.events ?? {}) as Record<string, unknown>
      if (requested && room && events[ASSISTANT_CONSENT_TYPE] !== 0) {
        await this.#client.sendStateEvent(
          roomId,
          EventType.RoomPowerLevels,
          {
            ...levels,
            events: { ...events, [ASSISTANT_CONSENT_TYPE]: 0 }
          },
          ''
        )
      }
      await this.#client.sendStateEvent(
        roomId,
        ASSISTANT_REQUEST_TYPE,
        // The time makes each one a new event: the homeserver keeps the former
        // one when the content is the same
        { assistant_id: assistantId, requested, ts: Date.now() },
        // Keyed by its sender, which the homeserver enforces for a key that
        // is a user id: no one asks nor answers in the name of another
        this.#client.getSafeUserId()
      )
    })
  }

  /**
   * One answer at a time, each on the homeserver's copy of the answers: a
   * copy the sync has not brought back yet would put back an answer the user
   * took back (D156).
   */
  #answerQueue: Promise<unknown> = Promise.resolve()

  saveAssistantAnswer(
    roomId: string,
    assistantId: string,
    accepted: boolean
  ): Promise<Result<RoomManagementError>> {
    const saved = this.#answerQueue.then(() =>
      attempt(async () => {
        const userId = this.#client.getSafeUserId()
        await this.#client.sendStateEvent(
          roomId,
          ASSISTANT_CONSENT_TYPE,
          buildAnswerContent(
            await this.#ownAnswers(roomId, userId),
            assistantId,
            accepted,
            Date.now()
          ),
          userId
        )
      })
    )
    this.#answerQueue = saved
    return saved
  }

  /**
   * The answers of the user in the room as the homeserver holds them now,
   * none before the first. Synapse gives the event with its time
   * (`format=event`); a server that gives only the content leaves the local
   * copy.
   */
  async #ownAnswers(roomId: string, userId: string): Promise<StoredAnswer[]> {
    try {
      const event = await this.#client.http.authedRequest<
        Record<string, unknown>
      >(
        Method.Get,
        `/rooms/${encodeURIComponent(roomId)}/state/${ASSISTANT_CONSENT_TYPE}/${encodeURIComponent(userId)}`,
        { format: 'event' }
      )
      const { content, origin_server_ts: ts } = event
      if (isRecord(content) && typeof ts === 'number') {
        return readAnswers(content, ts)
      }
    } catch (error) {
      if (error instanceof MatrixError && error.httpStatus === 404) return []
      throw error
    }
    const own = liveState(this.#client.getRoom(roomId))?.getStateEvents(
      ASSISTANT_CONSENT_TYPE,
      userId
    )
    return own ? readAnswers(own.getContent(), own.getTs()) : []
  }

  savePageStyle(
    roomId: string,
    change: { cover?: AttachmentUpload; accentColor?: string }
  ): Promise<Result<RoomManagementError>> {
    return attempt(async () => {
      const style = await this.fetchPageStyle(roomId)
      const coverUrl = change.cover
        ? (
            await this.#client.uploadContent(
              new Blob([new Uint8Array(change.cover.data)], {
                type: change.cover.mimeType
              }),
              { type: change.cover.mimeType, name: change.cover.name }
            )
          ).content_uri
        : style.coverUrl
      const accentColor = change.accentColor ?? style.accentColor
      await this.#client.sendStateEvent(
        roomId,
        PAGE_STYLE_TYPE,
        {
          ...(coverUrl ? { cover_url: coverUrl } : {}),
          ...(accentColor ? { accent_color: accentColor } : {})
        },
        ''
      )
    })
  }

  async fetchPublicPages(term: string): Promise<readonly PublicPage[]> {
    try {
      const { chunk } = await this.#client.publicRooms({
        limit: PUBLIC_ROOMS_LIMIT,
        filter: {
          generic_search_term: term,
          // A type of the app: not one of the SDK
          room_types: [PAGE_ROOM_TYPE as never]
        }
      })
      return chunk
        .filter(room => String(room.room_type) === PAGE_ROOM_TYPE)
        .map(room => ({
          ...toPublicRoom(room),
          avatarUrl: room.avatar_url ?? null
        }))
    } catch {
      return []
    }
  }

  async fetchSpaceChildren(spaceId: string): Promise<readonly SpaceChild[]> {
    try {
      const { rooms } = await this.#client.getRoomHierarchy(spaceId, 100, 1)
      return orderSpaceChildren(rooms, spaceId).map(room => ({
        roomId: room.room_id,
        name: roomLabel(room),
        topic: room.topic ?? null,
        avatarUrl: room.avatar_url ?? null,
        memberCount: room.num_joined_members,
        isSpace: room.room_type === RoomType.Space,
        isJoined:
          this.#client.getRoom(room.room_id)?.getMyMembership() === 'join',
        isJoinable: [JoinRule.Public, JoinRule.Restricted].includes(
          room.join_rule as JoinRule
        )
      }))
    } catch {
      return []
    }
  }

  async fetchPublicRooms(term: string): Promise<readonly PublicRoom[]> {
    try {
      // The directory of the homeserver alone, never of other servers (D42)
      const { chunk } = await this.#client.publicRooms({
        limit: PUBLIC_ROOMS_LIMIT,
        filter: { generic_search_term: term }
      })
      return chunk.map(toPublicRoom)
    } catch {
      return []
    }
  }

  async fetchRoomPreview(
    roomIdOrAlias: string,
    via: readonly string[]
  ): Promise<RoomPreview | null> {
    try {
      // MSC3266, stable since Matrix 1.15: the homeserver asks the servers
      // of the link for a room it is not in
      const summary = await this.#client.getRoomSummary(
        roomIdOrAlias,
        viaFor(roomIdOrAlias, this.#client.getDomain(), via)
      )
      return {
        ...toPublicRoom(summary),
        isJoined: summary.membership === KnownMembership.Join
      }
    } catch (error) {
      // A room the homeserver cannot describe (unknown, private): no preview
      if (
        error instanceof MatrixError &&
        UNDESCRIBED.has(error.httpStatus ?? 0)
      )
        return null
      throw error
    }
  }

  async fetchAllPublicRooms(): Promise<readonly PublicRoom[]> {
    const rooms: PublicRoom[] = []
    let since: string | undefined
    try {
      // ponytail: whole directory up to BROWSE_LIMIT rooms; page it on
      // scroll when a homeserver lists more
      do {
        const page = await this.#client.publicRooms({
          limit: BROWSE_PAGE_SIZE,
          ...(since ? { since } : {})
        })
        rooms.push(...page.chunk.map(toPublicRoom))
        since = page.next_batch
      } while (since && rooms.length < BROWSE_LIMIT)
    } catch {
      // The pages read so far
    }
    return rooms.slice(0, BROWSE_LIMIT)
  }
}
