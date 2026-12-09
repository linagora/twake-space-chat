import { MatrixError, Preset, type MatrixClient } from 'matrix-js-sdk'

import { type RoomManagementError } from '@/application/ports/RoomManagement'
import { NOTES_ROOM_ACCOUNT_DATA, NOTES_ROOM_TYPE } from '@/domain/room'
import { type CreateRoomResult } from '@/domain/roomManagement'

import { ENCRYPTION_STATE } from './roomCreation'
import { toError } from './roomManagementSupport'

/** The server refuses the state of a room the user left, or that is gone. */
function isGone(error: unknown): boolean {
  return (
    error instanceof MatrixError &&
    (error.httpStatus === 403 || error.httpStatus === 404)
  )
}

/** The id the account data points at, if it holds one. */
function pointedRoomId(client: MatrixClient): string | null {
  const roomId = client
    .getAccountData(NOTES_ROOM_ACCOUNT_DATA)
    ?.getContent<{ room_id?: unknown }>().room_id
  return typeof roomId === 'string' && roomId !== '' ? roomId : null
}

/**
 * The room is a notes room the user is still in. Asked of the server: the
 * room may be out of the sliding sync window.
 */
async function isMyNotesRoom(
  client: MatrixClient,
  roomId: string
): Promise<boolean> {
  const create = await client.getStateEvent(roomId, 'm.room.create', '')
  if (create.type !== NOTES_ROOM_TYPE) return false
  // Synapse still shows the state to a user who left: their own
  // membership says whether the room is still theirs
  const member = await client.getStateEvent(
    roomId,
    'm.room.member',
    client.getSafeUserId()
  )
  return member.membership === 'join'
}

/** The room of the account data, if it is still the user's notes room. */
async function findNotesRoom(client: MatrixClient): Promise<string | null> {
  const roomId = pointedRoomId(client)
  if (roomId === null) return null
  try {
    return (await isMyNotesRoom(client, roomId)) ? roomId : null
  } catch (error) {
    // Gone, or never joined: the server refuses its state; a new room
    // takes its place
    if (isGone(error)) return null
    throw error
  }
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
    const found = await findNotesRoom(client)
    if (found) return { ok: true, roomId: found }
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
