import { MatrixError, Preset, type MatrixClient } from 'matrix-js-sdk'

import { type RoomManagementError } from '@/application/ports/RoomManagement'
import { NOTES_ROOM_ACCOUNT_DATA, NOTES_ROOM_TYPE } from '@/domain/room'
import { type CreateRoomResult } from '@/domain/roomManagement'

import { ENCRYPTION_STATE } from './roomCreation'
import { toError } from './roomManagementSupport'

/** The room of the account data, if the server still shows it as a notes room. */
async function findNotesRoom(client: MatrixClient): Promise<string | null> {
  const content: { room_id?: unknown } | undefined = client
    .getAccountData(NOTES_ROOM_ACCOUNT_DATA)
    ?.getContent<{ room_id?: unknown }>()
  const roomId = content?.room_id
  if (typeof roomId !== 'string' || !roomId) return null
  try {
    // Asked of the server: the room may be out of the sliding sync window
    const create = await client.getStateEvent(roomId, 'm.room.create', '')
    return create.type === NOTES_ROOM_TYPE ? roomId : null
  } catch (error) {
    // Left or gone: the server refuses its state; a new room takes its place
    if (
      error instanceof MatrixError &&
      [403, 404].includes(error.httpStatus ?? 0)
    )
      return null
    throw error
  }
}

export type NotesRoomOptions = { name: string; avatarUrl: string | null }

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
