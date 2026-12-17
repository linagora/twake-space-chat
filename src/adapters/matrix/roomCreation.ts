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
    events: {
      [CALL_MEMBER_TYPE]: 0,
      ...Object.fromEntries(BOT_COMMANDS_TYPES.map(type => [type, 0])),
      [POLL_RESPONSE]: 0,
      'm.poll.response': 0,
      [THREAD_RESOLVED]: 0,
      [ASSISTANT_CONSENT_TYPE]: 0,
      [PUBLIC_PAGE_STATE_TYPE]: ADMIN_LEVEL,
      [SCRIBE_STATE_TYPE]: ADMIN_LEVEL,
      [GIFS_STATE_TYPE]: ADMIN_LEVEL,
      [FORUM_STATUS_TYPE]: MODERATOR_LEVEL,
      ...(page?.allowsReactions ? { [EventType.Reaction]: 0 } : {})
    }
  }
}

function pageState(
  page: NewPage | undefined
): NonNullable<ICreateRoomOpts['initial_state']> {
  return [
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

function accessOf(
  room: NewRoom,
  page: NewPage | undefined
): Record<'isOpenPage' | 'isPublic' | 'isEncrypted' | 'isListed', boolean> {
  const isOpenPage = page?.access === 'open'
  const isPublic = room.isPublic === true || isOpenPage
  return {
    isOpenPage,
    isPublic,
    isEncrypted: room.isEncrypted === true && !isPublic,
    isListed: isPublic || page?.access === 'approval'
  }
}

export function buildCreateRoomOptions(
  room: NewRoom,
  ownServer: string | null = null
): ICreateRoomOpts {
  const page = room.kind === 'page' ? room.page : undefined
  const { isOpenPage, isPublic, isEncrypted, isListed } = accessOf(room, page)
  return {
    name: room.name,
    ...(room.topic === '' ? {} : { topic: room.topic }),
    preset: isPublic ? Preset.PublicChat : Preset.PrivateChat,
    ...(isListed ? { visibility: Visibility.Public } : {}),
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
