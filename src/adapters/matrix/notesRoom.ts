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

/** The `m.room.create` of a room the client holds. */
function createOf(room: Room): MatrixEvent | null {
  return (
    room
      .getLiveTimeline()
      .getState(EventTimeline.FORWARDS)
      ?.getStateEvents('m.room.create', '') ?? null
  )
}

/** The notes rooms the client holds and the user is in, the oldest first. */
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

/** Nothing was ever written there: its loaded timeline starts at its creation. */
function isEmpty(room: Room): boolean {
  const events = room.getLiveTimeline().getEvents()
  return (
    events.some(event => event.getType() === 'm.room.create') &&
    !events.some(event =>
      ['m.room.message', 'm.room.encrypted'].includes(event.getType())
    )
  )
}

/**
 * One notes room only (D908): two devices opening it first at once make two;
 * the other ones are left while empty, kept as soon as they hold a note.
 */
async function leaveEmptyDuplicates(
  client: MatrixClient,
  keptId: string
): Promise<void> {
  const duplicates = heldNotesRooms(client).filter(
    room => room.roomId !== keptId && isEmpty(room)
  )
  // ponytail: runs when the room is opened, not on every sync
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

/** The room of the account data, else the oldest notes room the client holds. */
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
