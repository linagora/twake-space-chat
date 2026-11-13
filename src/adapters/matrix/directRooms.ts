import {
  KnownMembership,
  Preset,
  type MatrixClient,
  type Room
} from 'matrix-js-sdk'

import { type RoomManagementError } from '@/application/ports/RoomManagement'
import { CALL_MEMBER_TYPE } from '@/domain/extensions'
import { type CreateRoomResult } from '@/domain/roomManagement'

import { ENCRYPTION_STATE } from './roomCreation'
import {
  addDirectRoom,
  readDirectFromInvites,
  readDirectRooms
} from './roomFlags'
import { findUnknownUser } from './roomInvites'
import { attempt, toError } from './roomManagementSupport'

/** The other joined, is invited, or is not loaded yet in a room of two. */
function isPeerPresent(room: Room | null, userId: string): boolean {
  const other = room?.getMember(userId)?.membership
  return (
    other === KnownMembership.Join ||
    other === KnownMembership.Invite ||
    (other === undefined && (room?.getInvitedAndJoinedMemberCount() ?? 0) >= 2)
  )
}

/**
 * The direct room with this user the user is in, the latest one first:
 * `present` when the other joined it, is invited, or is not loaded yet
 * ($LAZY: a person who sent nothing lately) while the room counts two
 * people; else gone (they left, or their leave is out of the sync). Null
 * when the user is in none.
 */
function existingDirectRoom(
  client: MatrixClient,
  userId: string
): { roomId: string; isPeerGone: boolean } | null {
  const direct: Record<string, string[] | undefined> = readDirectRooms(client)
  // Rooms made by an is_direct invitation count too: m.direct may lack them
  const invited = [...readDirectFromInvites(client)]
    .filter(([, peer]) => peer === userId)
    .map(([roomId]) => roomId)
  const mine = [...new Set([...(direct[userId] ?? []), ...invited])]
    .map(roomId => client.getRoom(roomId))
    .filter(room => room?.getMyMembership() === KnownMembership.Join)
  const present = mine.filter(room => isPeerPresent(room, userId))
  const room = present.at(-1) ?? mine.at(-1)
  return room ? { roomId: room.roomId, isPeerGone: present.length === 0 } : null
}

export function readDirectRoomId(
  client: MatrixClient,
  userId: string
): string | null {
  const existing = existingDirectRoom(client, userId)
  return existing && !existing.isPeerGone ? existing.roomId : null
}

export async function createDirectRoom(
  client: MatrixClient,
  userId: string,
  options: { isEncrypted?: boolean } = {}
): Promise<CreateRoomResult<RoomManagementError>> {
  const existing = existingDirectRoom(client, userId)
  if (existing && !existing.isPeerGone) {
    return { ok: true, roomId: existing.roomId }
  }
  // They left (an assistant does on /delete): asked back into the same
  // room, never a second one beside it (D357). A new room only when the
  // invitation fails
  if (existing) {
    const back = await attempt(() => client.invite(existing.roomId, userId))
    if (back.ok) {
      // Read as theirs again by every client, if m.direct lacked it
      const remember = addDirectRoom(client, userId, existing.roomId)
      // eslint-disable-next-line no-restricted-syntax -- expected: the room is back, m.direct is a convenience
      await remember.catch(() => undefined)
      return { ok: true, roomId: existing.roomId }
    }
  }
  // Synapse makes the room before it invites, then waits minutes on a
  // server that does not answer: ask for their profile first (bounded by
  // the server), and make no room for an account nobody holds
  const unknown = await findUnknownUser(client, userId)
  if (unknown) {
    // A deactivated person: their old room stays readable (D673)
    return existing
      ? { ok: true, roomId: existing.roomId }
      : { ok: false, error: unknown }
  }
  try {
    const { room_id: roomId } = await client.createRoom({
      is_direct: true,
      invite: [userId],
      preset: Preset.TrustedPrivateChat,
      power_level_content_override: { events: { [CALL_MEMBER_TYPE]: 0 } },
      // In the clear unless asked; turned on later from its info (D203)
      initial_state: options.isEncrypted === true ? [ENCRYPTION_STATE] : []
    })
    // m.direct: how every client knows the room is a conversation with them
    await addDirectRoom(client, userId, roomId)
    return { ok: true, roomId }
  } catch (error) {
    return { ok: false, error: toError(error) }
  }
}
