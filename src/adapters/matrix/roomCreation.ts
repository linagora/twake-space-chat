import {
  EventType,
  Preset,
  RoomType,
  Visibility,
  type ICreateRoomOpts,
  type MatrixClient
} from 'matrix-js-sdk'

import { type RoomManagementError } from '@/application/ports/RoomManagement'
import { expected, ignoreExpected } from '@/domain/expected'
import { CALL_MEMBER_TYPE, FORUM_STATUS_TYPE } from '@/domain/extensions'
import {
  FORUM_ROOM_TYPE,
  GIFS_STATE_TYPE,
  PAGE_ROOM_TYPE,
  PUBLIC_PAGE_STATE_TYPE,
  SCRIBE_STATE_TYPE,
  VOICE_ROOM_TYPE
} from '@/domain/room'
import {
  ADMIN_LEVEL,
  MODERATOR_LEVEL,
  type CreateRoomResult,
  type NewPage,
  type NewRoom
} from '@/domain/roomManagement'

import { ASSISTANT_CONSENT_TYPE } from './assistantConsent'
import { BOT_COMMANDS_TYPES } from './botCommands'
import { withMeetingLevel } from './meetingLevel'
import { POLL_RESPONSE } from './polls'
import { readPowerLevel } from './powerLevels'
import { toError, viaFor } from './roomManagementSupport'
import { readPermissions } from './roomPermissions'
import { THREAD_RESOLVED } from './threadResolved'

export const ENCRYPTION_STATE = {
  type: EventType.RoomEncryption,
  state_key: '',
  content: { algorithm: 'm.megolm.v1.aes-sha2' as const }
}

function creationContent(
  room: NewRoom
): Pick<ICreateRoomOpts, 'creation_content'> {
  if (room.kind === 'space')
    return { creation_content: { type: RoomType.Space } }
  if (room.kind === 'voice') {
    return { creation_content: { type: VOICE_ROOM_TYPE } }
  }
  if (room.kind === 'page')
    return { creation_content: { type: PAGE_ROOM_TYPE } }
  if (room.kind === 'forum') {
    return { creation_content: { type: FORUM_ROOM_TYPE } }
  }
  return {}
}

function powerLevelsOverride(
  room: NewRoom,
  page: NewPage | undefined
): ICreateRoomOpts['power_level_content_override'] {
  return {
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
      // The Scribe and the GIFs are switches of the owner too (D215, D146)
      [SCRIBE_STATE_TYPE]: ADMIN_LEVEL,
      [GIFS_STATE_TYPE]: ADMIN_LEVEL,
      // Moderators give the status of a post of a forum
      [FORUM_STATUS_TYPE]: MODERATOR_LEVEL,
      // Followers react when the Broadcast lets them (D90)
      ...(page?.allowsReactions ? { [EventType.Reaction]: 0 } : {})
    }
  }
}

/** The state of a Broadcast: its access and history; no public page until its owner turns it on (D896). */
function pageState(
  page: NewPage | undefined
): NonNullable<ICreateRoomOpts['initial_state']> {
  return [
    // Its history is read by anyone, the public page too (D90); never
    // for a channel, which `public_chat` leaves to its members
    ...(page?.access === 'open'
      ? [
          {
            type: EventType.RoomHistoryVisibility,
            state_key: '',
            content: { history_visibility: 'world_readable' }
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
      : [])
  ]
}

/**
 * The link to the space, and the right to join it for its members, except
 * for a room open to all or a Broadcast: its access is its own (D688).
 */
function parentState(
  parent: string | null,
  keepsOwnAccess: boolean,
  ownServer: string | null
): NonNullable<ICreateRoomOpts['initial_state']> {
  if (!parent) return []
  return [
    {
      type: EventType.SpaceParent,
      state_key: parent,
      content: { via: viaFor(parent, ownServer), canonical: true }
    },
    // Any member of the space may join, without an invitation
    ...(keepsOwnAccess
      ? []
      : [
          {
            type: EventType.RoomJoinRules,
            state_key: '',
            content: {
              join_rule: 'restricted',
              allow: [{ type: 'm.room_membership', room_id: parent }]
            }
          }
        ])
  ]
}

/** What the creator chose, as the options and the state below need it. */
function accessOf(
  room: NewRoom,
  page: NewPage | undefined
): Record<'isOpenPage' | 'isPublic' | 'isEncrypted' | 'isListed', boolean> {
  const isOpenPage = page?.access === 'open'
  const isPublic = room.isPublic === true || isOpenPage
  return {
    isOpenPage,
    isPublic,
    // A public room is never encrypted (D187)
    isEncrypted: room.isEncrypted === true && !isPublic,
    // A Broadcast on approval is in the directory too: found, then asked for
    isListed: isPublic || page?.access === 'approval'
  }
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
  const page = room.kind === 'page' ? room.page : undefined
  const { isOpenPage, isPublic, isEncrypted, isListed } = accessOf(room, page)
  return {
    name: room.name,
    ...(room.topic === '' ? {} : { topic: room.topic }),
    // Public: anyone may join, and the directory lists it (D42)
    preset: isPublic ? Preset.PublicChat : Preset.PrivateChat,
    ...(isListed ? { visibility: Visibility.Public } : {}),
    // The address of its public page, `/b/<slug>` (D90)
    ...(isOpenPage ? { room_alias_name: page?.slug } : {}),
    ...creationContent(room),
    power_level_content_override: powerLevelsOverride(room, page),
    initial_state: [
      ...(isEncrypted ? [ENCRYPTION_STATE] : []),
      ...pageState(page),
      ...parentState(room.parentSpaceId, isPublic || !!page, ownServer)
    ]
  }
}

async function addToSpace(
  client: MatrixClient,
  room: NewRoom,
  parent: string,
  roomId: string
): Promise<void> {
  try {
    await client.sendStateEvent(
      parent,
      EventType.SpaceChild,
      {
        via: viaFor(roomId, client.getDomain()),
        ...(room.isSuggested ? { suggested: true } : {})
      },
      roomId
    )
  } catch (error) {
    // Never leave a room outside the space it was made for
    await client
      .leave(roomId)
      .catch(
        expected(
          'the room is already being abandoned, the first error is the one thrown'
        )
      )
    await client
      .forget(roomId)
      .catch(expected('same, the first error is the one thrown'))
    throw error
  }
}

/**
 * Some homeservers (matrix.linagora.com) rewrite the power levels of
 * `createRoom` and drop our override (D90): read what was stored and, if
 * members can still post, raise the level to post above theirs. Best effort:
 * the room exists, so a failure here never fails the creation.
 */
async function keepMembersFromPosting(
  client: MatrixClient,
  roomId: string
): Promise<void> {
  const levels: Record<string, unknown> = await client
    .getStateEvent(roomId, EventType.RoomPowerLevels, '')
    .catch(
      expected('best effort, the room is made', { events_default: Infinity })
    )
  const members = readPowerLevel(levels, 'users_default')
  if (readPowerLevel(levels, 'events_default') > members) return
  await client
    .sendStateEvent(
      roomId,
      EventType.RoomPowerLevels,
      { ...levels, events_default: Math.max(MODERATOR_LEVEL, members + 1) },
      ''
    )
    .catch(expected('best effort, the room is made'))
}

/**
 * The meetings state opened to the moderators of the new room, from the
 * levels the server stored. Best effort, as above.
 */
async function openMeetingsToModerators(
  client: MatrixClient,
  roomId: string
): Promise<void> {
  try {
    const levels = await client.getStateEvent(
      roomId,
      EventType.RoomPowerLevels,
      ''
    )
    const content = withMeetingLevel(levels, false)
    if (content) {
      await client.sendStateEvent(
        roomId,
        EventType.RoomPowerLevels,
        content,
        ''
      )
    }
  } catch (error) {
    ignoreExpected(error, 'best effort, the room is made')
    return
  }
}

export async function createRoom(
  client: MatrixClient,
  room: NewRoom
): Promise<CreateRoomResult<RoomManagementError>> {
  const parent = room.parentSpaceId
  // A space not synced yet (just created) is checked by the server alone
  if (
    parent &&
    client.getRoom(parent) &&
    !readPermissions(client.getRoom(parent), client.getUserId() ?? '')
      .canAddChildren
  ) {
    return { ok: false, error: 'forbidden' }
  }
  try {
    const { room_id: roomId } = await client.createRoom(
      buildCreateRoomOptions(room, client.getDomain())
    )
    if (parent) await addToSpace(client, room, parent, roomId)
    if (room.kind === 'broadcast' || room.kind === 'page') {
      await keepMembersFromPosting(client, roomId)
    }
    if (room.kind !== 'space') await openMeetingsToModerators(client, roomId)
    return { ok: true, roomId }
  } catch (error) {
    return { ok: false, error: toError(error) }
  }
}
