import {
  MatrixError,
  Preset,
  EventTimeline,
  type MatrixClient,
  type MatrixEvent,
  type Room
} from 'matrix-js-sdk'

import { type RoomManagementError } from '@/application/ports/RoomManagement'
import { expected } from '@/domain/expected'
import { NOTES_ROOM_ACCOUNT_DATA, NOTES_ROOM_TYPE } from '@/domain/room'
import { type CreateRoomResult } from '@/domain/roomManagement'

import { ENCRYPTION_STATE } from './roomCreation'
import { toError } from './roomManagementSupport'

function isGone(error: unknown): boolean {
  return (
    error instanceof MatrixError &&
    (error.httpStatus === 403 || error.httpStatus === 404)
  )
}

function pointedRoomId(client: MatrixClient): string | null {
  const roomId = client
    .getAccountData(NOTES_ROOM_ACCOUNT_DATA)
    ?.getContent<{ room_id?: unknown }>().room_id
  return typeof roomId === 'string' && roomId !== '' ? roomId : null
}

async function isMyNotesRoom(
  client: MatrixClient,
  roomId: string
): Promise<boolean> {
  const create = await client.getStateEvent(roomId, 'm.room.create', '')
  if (create.type !== NOTES_ROOM_TYPE) return false
  const member = await client.getStateEvent(
    roomId,
    'm.room.member',
    client.getSafeUserId()
  )
  return member.membership === 'join'
}

async function findNotesRoom(client: MatrixClient): Promise<string | null> {
  const roomId = pointedRoomId(client)
  if (roomId === null) return null
  try {
    return (await isMyNotesRoom(client, roomId)) ? roomId : null
  } catch (error) {
    if (isGone(error)) return null
    throw error
  }
}

function createOf(room: Room): MatrixEvent | null {
  return (
    room
      .getLiveTimeline()
      .getState(EventTimeline.FORWARDS)
      ?.getStateEvents('m.room.create', '') ?? null
  )
}

function heldNotesRooms(client: MatrixClient): Room[] {
  return client
    .getRooms()
    .flatMap(room => {
      const create = createOf(room)
      return room.getMyMembership() === 'join' &&
        create?.getContent().type === NOTES_ROOM_TYPE
        ? [{ room, createdAt: create.getTs() }]
        : []
    })
    .sort((a, b) => a.createdAt - b.createdAt)
    .map(held => held.room)
}

function isEmpty(room: Room): boolean {
  const events = room.getLiveTimeline().getEvents()
  return (
    events.some(event => event.getType() === 'm.room.create') &&
    !events.some(event =>
      ['m.room.message', 'm.room.encrypted'].includes(event.getType())
    )
  )
}

async function leaveEmptyDuplicates(
  client: MatrixClient,
  keptId: string
): Promise<void> {
  const duplicates = heldNotesRooms(client).filter(
    room => room.roomId !== keptId && isEmpty(room)
  )
  await Promise.all(
    duplicates.map(room =>
      client
        .leave(room.roomId)
        .catch(
          expected(
            'an empty duplicate left behind is tried again at the next open, the open never depends on it'
          )
        )
    )
  )
}

async function existingNotesRoom(client: MatrixClient): Promise<string | null> {
  const pointed = await findNotesRoom(client)
  if (pointed) return pointed
  const held = heldNotesRooms(client)[0]
  if (!held) return null
  await client.setAccountData(NOTES_ROOM_ACCOUNT_DATA, {
    room_id: held.roomId
  })
  return held.roomId
}

export interface NotesRoomOptions {
  name: string
  avatarUrl: string | null
}

export async function saveNotesRoom(
  client: MatrixClient,
  options: NotesRoomOptions
): Promise<CreateRoomResult<RoomManagementError>> {
  try {
    const found = await existingNotesRoom(client)
    if (found) {
      await leaveEmptyDuplicates(client, found)
      return { ok: true, roomId: found }
    }
    const { room_id: roomId } = await client.createRoom({
      preset: Preset.PrivateChat,
      name: options.name,
      creation_content: { type: NOTES_ROOM_TYPE },
      initial_state: [
        ENCRYPTION_STATE,
        ...(options.avatarUrl
          ? [
              {
                type: 'm.room.avatar',
                state_key: '',
                content: { url: options.avatarUrl }
              }
            ]
          : [])
      ]
    })
    await client.setAccountData(NOTES_ROOM_ACCOUNT_DATA, { room_id: roomId })
    return { ok: true, roomId }
  } catch (error) {
    return { ok: false, error: toError(error) }
  }
}
