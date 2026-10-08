import {
  EventType,
  KnownMembership,
  MatrixError,
  Preset,
  RoomEvent,
  RoomType,
  Visibility,
  type ICreateRoomOpts,
  type MatrixClient,
  type Room
} from 'matrix-js-sdk'

import {
  type RoomManagement,
  type RoomManagementError
} from '@/application/ports/RoomManagement'
import { type AttachmentUpload } from '@/domain/attachment'
import { type Result } from '@/domain/result'
import { VOICE_ROOM_TYPE } from '@/domain/room'
import {
  readArchive,
  withArchived,
  type ArchivedRoom
} from '@/domain/roomArchive'
import {
  computeRole,
  MODERATOR_LEVEL,
  NO_PERMISSIONS,
  type CreateRoomResult,
  type NewRoom,
  type PublicRoom,
  type RoomInvite,
  type RoomMemberDetail,
  type RoomPermissions,
  type SpaceChild
} from '@/domain/roomManagement'

/** The rooms the user left, in the account data (D76). */
const ARCHIVE_TYPE = 'app.twake.chat.archived_rooms'

const ENCRYPTION_STATE = {
  type: EventType.RoomEncryption,
  state_key: '',
  content: { algorithm: 'm.megolm.v1.aes-sha2' }
}

/** Rooms of the public directory shown for one search. */
const PUBLIC_ROOMS_LIMIT = 20

/** The content of `m.room.power_levels`, empty when the room has none. */
function powerLevelsOf(room: Room): Record<string, unknown> {
  return (
    liveState(room)
      ?.getStateEvents(EventType.RoomPowerLevels, '')
      ?.getContent() ?? {}
  )
}

/** Creators of a room v12: they sit above every power level and are never banned. */
function creatorsOf(room: Room): Set<string> {
  const create = liveState(room)?.getStateEvents(EventType.RoomCreate, '')
  const content = create?.getContent()
  const version = String(content?.room_version ?? '1')
  const isV12 = Number.parseInt(version, 10) >= 12 || version.includes('hydra')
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

/** The server part of a room id, for `via` when joining through a space. */
function serverOf(id: string): string {
  return id.slice(id.indexOf(':') + 1)
}

function toError(error: unknown): RoomManagementError {
  if (error instanceof MatrixError) {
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

import { BOT_COMMANDS_TYPES, isBotMember } from './botCommands'
import { liveState } from './liveState'
import { displayNameOf, roomLabel, toPerson } from './members'
import { POLL_RESPONSE } from './polls'
import { readPowerLevel } from './powerLevels'
import { readDirectRooms } from './roomFlags'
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

/** The state event of a call membership (MatrixRTC, matrix-js-sdk default). */
const CALL_MEMBER_TYPE = 'org.matrix.msc3401.call.member'

/**
 * The options of `createRoom` for a new room (DECISION.md D17): a channel
 * and a space are in the clear (a direct conversation is encrypted, apart).
 */
export function buildCreateRoomOptions(room: NewRoom): ICreateRoomOpts {
  const parent = room.parentSpaceId
  const isPublic = room.isPublic === true
  return {
    name: room.name,
    ...(room.topic === '' ? {} : { topic: room.topic }),
    // Public: anyone may join, and the directory lists it (D42)
    preset: isPublic ? Preset.PublicChat : Preset.PrivateChat,
    ...(isPublic ? { visibility: Visibility.Public } : {}),
    ...(room.kind === 'space'
      ? { creation_content: { type: RoomType.Space } }
      : room.kind === 'voice'
        ? { creation_content: { type: VOICE_ROOM_TYPE } }
        : {}),
    power_level_content_override: {
      ...(room.kind === 'broadcast' ? { events_default: MODERATOR_LEVEL } : {}),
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
        [THREAD_RESOLVED]: 0
      }
    },
    initial_state: [
      ...(parent
        ? [
            {
              type: EventType.SpaceParent,
              state_key: parent,
              content: { via: [serverOf(parent)], canonical: true }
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
        void this.#archive(room.roomId, this.#describe(room))
      }
    })
  }

  #describe(room: Room): Omit<ArchivedRoom, 'roomId'> {
    return {
      name: room.name,
      isDirect: Object.values(readDirectRooms(this.#client)).some(ids =>
        ids.includes(room.roomId)
      ),
      leftAt: Date.now()
    }
  }

  /** One change at a time: each reads the list the last one wrote. */
  #archiveQueue: Promise<unknown> = Promise.resolve()

  #archive(
    roomId: string,
    room: Omit<ArchivedRoom, 'roomId'> | null
  ): Promise<unknown> {
    this.#archiveQueue = this.#archiveQueue.then(async () => {
      try {
        const rooms = readArchive(this.#readArchive())
        await this.#client.setAccountData(
          ARCHIVE_TYPE as never,
          { rooms: withArchived(rooms, roomId, room) } as never
        )
        return undefined
      } catch {
        // The archive is a convenience: never fail a leave over it
        return undefined
      }
    })
    return this.#archiveQueue
  }

  #readArchive(): unknown {
    return this.#client.getAccountData(ARCHIVE_TYPE as never)?.getContent()
  }

  fetchArchive(): Promise<readonly ArchivedRoom[]> {
    return Promise.resolve(readArchive(this.#readArchive()))
  }

  async saveForget(roomId: string): Promise<Result<RoomManagementError>> {
    const result = await attempt(() => this.#client.forget(roomId))
    if (result.ok) await this.#archive(roomId, null)
    return result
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
        buildCreateRoomOptions(room)
      )
      if (parent) {
        try {
          await this.#client.sendStateEvent(
            parent,
            EventType.SpaceChild,
            { via: [serverOf(roomId)] },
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
   * A direct room with this user that both still take part in: the user
   * joined it, the other joined it or is invited. The latest one wins.
   */
  #existingDirectRoom(userId: string): string | null {
    const direct: Record<string, string[] | undefined> = readDirectRooms(
      this.#client
    )
    const usable = (direct[userId] ?? []).filter(roomId => {
      const room = this.#client.getRoom(roomId)
      const other = room?.getMember(userId)?.membership
      return (
        room?.getMyMembership() === KnownMembership.Join &&
        (other === KnownMembership.Join || other === KnownMembership.Invite)
      )
    })
    return usable.at(-1) ?? null
  }

  fetchDirectRoomId(userId: string): Promise<string | null> {
    return Promise.resolve(this.#existingDirectRoom(userId))
  }

  async saveDirectRoom(
    userId: string
  ): Promise<CreateRoomResult<RoomManagementError>> {
    const existing = this.#existingDirectRoom(userId)
    if (existing) return { ok: true, roomId: existing }
    try {
      const { room_id: roomId } = await this.#client.createRoom({
        is_direct: true,
        invite: [userId],
        preset: Preset.TrustedPrivateChat,
        power_level_content_override: { events: { [CALL_MEMBER_TYPE]: 0 } },
        initial_state: [ENCRYPTION_STATE]
      })
      // m.direct: how every client knows the room is a conversation with them
      const direct = readDirectRooms(this.#client)
      await this.#client.setAccountData(EventType.Direct, {
        ...direct,
        [userId]: [...(direct[userId] ?? []), roomId]
      })
      return { ok: true, roomId }
    } catch (error) {
      return { ok: false, error: toError(error) }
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
            inviterName: inviterId ? displayNameOf(room, inviterId) : null,
            isSpace: room.isSpaceRoom(),
            isDirect: own?.getContent().is_direct === true
          }
        })
    )
  }

  saveInviteAnswer(
    roomId: string,
    accept: boolean
  ): Promise<Result<RoomManagementError>> {
    return attempt(() =>
      accept ? this.#client.joinRoom(roomId) : this.#client.leave(roomId)
    )
  }

  async saveJoin(roomIdOrAlias: string): Promise<Result<RoomManagementError>> {
    const result = await attempt(() =>
      this.#client.joinRoom(roomIdOrAlias, {
        viaServers: [serverOf(roomIdOrAlias)]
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

  saveMemberInvite(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>> {
    return attempt(() => this.#client.invite(roomId, userId))
  }

  saveMemberRemoval(
    roomId: string,
    userId: string
  ): Promise<Result<RoomManagementError>> {
    return attempt(() => this.#client.kick(roomId, userId))
  }

  saveRoomReport(
    roomId: string,
    reason: string
  ): Promise<Result<RoomManagementError>> {
    return attempt(() => this.#client.reportRoom(roomId, reason))
  }

  saveMemberBan(
    roomId: string,
    userId: string,
    reason: string | null
  ): Promise<Result<RoomManagementError>> {
    return attempt(() => this.#client.ban(roomId, userId, reason ?? undefined))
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
    powerLevel: number
  ): Promise<Result<RoomManagementError>> {
    return attempt(() => this.#client.setPowerLevel(roomId, userId, powerLevel))
  }

  async fetchMembers(roomId: string): Promise<readonly RoomMemberDetail[]> {
    const room = this.#client.getRoom(roomId)
    if (!room) return []
    // Sliding sync loads members lazily: the list needs the full one
    await room.loadMembersIfNeeded().catch(() => undefined)
    const eventsDefault = readPowerLevel(powerLevelsOf(room), 'events_default')
    const creators = creatorsOf(room)
    return room
      .getMembers()
      .filter(
        member =>
          member.membership === KnownMembership.Join ||
          member.membership === KnownMembership.Invite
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
      canAddChildren:
        room.isSpaceRoom() &&
        state.maySendStateEvent(EventType.SpaceChild, userId),
      ownPowerLevel: level,
      isManagedBySpace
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

  async fetchSpaceChildren(spaceId: string): Promise<readonly SpaceChild[]> {
    try {
      const { rooms } = await this.#client.getRoomHierarchy(spaceId, 100, 1)
      return rooms
        .filter(room => room.room_id !== spaceId)
        .map(room => ({
          roomId: room.room_id,
          name: roomLabel(room),
          topic: room.topic ?? null,
          memberCount: room.num_joined_members,
          isSpace: room.room_type === RoomType.Space,
          isJoined:
            this.#client.getRoom(room.room_id)?.getMyMembership() === 'join'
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
      return chunk.map(room => ({
        roomId: room.room_id,
        name: roomLabel(room),
        topic: room.topic ?? null,
        memberCount: room.num_joined_members
      }))
    } catch {
      return []
    }
  }
}
