import { KnownMembership, MatrixError, type MatrixClient } from 'matrix-js-sdk'

import { type RoomManagementError } from '@/application/ports/RoomManagement'
import { type Result } from '@/domain/result'
import { isOnOtherServer, type RoomInvite } from '@/domain/roomManagement'

import { addDirectRoom } from './roomFlags'
import { attempt } from './roomManagementSupport'

/**
 * Why this person cannot be invited: `unknown_user` (404, nobody holds the
 * id) or `server_unreachable` (5xx, their server does not answer, a wrong
 * domain too). Null when the account answers, or hides its profile (403).
 * Used by: inviteMember, createDirectRoom.
 */
export async function findUnknownUser(
  client: MatrixClient,
  userId: string
): Promise<RoomManagementError | null> {
  try {
    await client.getProfileInfo(userId)
    return null
  } catch (error) {
    if (!(error instanceof MatrixError)) return 'request_failed'
    if (error.httpStatus === 404) return 'unknown_user'
    return (error.httpStatus ?? 0) >= 500 ? 'server_unreachable' : null
  }
}

export function readInvites(client: MatrixClient): RoomInvite[] {
  const userId = client.getUserId() ?? ''
  return client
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
        isIgnored: inviterId ? client.isUserIgnored(inviterId) : false
      }
    })
}

export function answerInvite(
  client: MatrixClient,
  roomId: string,
  accept: boolean
): Promise<Result<RoomManagementError>> {
  if (!accept) return attempt(() => client.leave(roomId))
  // An invitation to a direct room: the invitee writes m.direct too, as the
  // inviter did, or the room reads as a group of two
  const invite = client.getRoom(roomId)?.getMember(client.getUserId() ?? '')
    ?.events.member
  const inviterId =
    invite?.getContent().is_direct === true ? invite.getSender() : undefined
  return attempt(async () => {
    await client.joinRoom(roomId)
    // Joined all the same: the list only shows it as a group
    if (inviterId) {
      // eslint-disable-next-line no-restricted-syntax -- expected: the room is joined, m.direct is a convenience
      await addDirectRoom(client, inviterId, roomId).catch(() => undefined)
    }
  })
}

export async function inviteMember(
  client: MatrixClient,
  roomId: string,
  userId: string
): Promise<Result<RoomManagementError>> {
  // An invitation waits minutes on a server that does not answer, as a
  // new direct room does: the profile first
  const unknown = await findUnknownUser(client, userId)
  if (unknown) return { ok: false, error: unknown }
  const result = await attempt(() => client.invite(roomId, userId))
  if (result.ok || result.error !== 'forbidden') return result
  // Synapse refuses both with 403: say which, as the user can act on it
  const membership = client.getRoom(roomId)?.getMember(userId)?.membership
  if (membership === KnownMembership.Ban) return { ok: false, error: 'banned' }
  if (membership === KnownMembership.Join) {
    return { ok: false, error: 'already_member' }
  }
  return result
}
