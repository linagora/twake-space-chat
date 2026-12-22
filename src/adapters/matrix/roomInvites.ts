import { KnownMembership, MatrixError, type MatrixClient } from 'matrix-js-sdk'

import { type RoomManagementError } from '@/application/ports/RoomManagement'
import { expected } from '@/domain/expected'
import { type Result } from '@/domain/result'
import { isOnOtherServer, type RoomInvite } from '@/domain/roomManagement'

import { addDirectRoom } from './roomFlags'
import { attempt } from './roomManagementSupport'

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
  const invite = client.getRoom(roomId)?.getMember(client.getUserId() ?? '')
    ?.events.member
  const inviterId =
    invite?.getContent().is_direct === true ? invite.getSender() : undefined
  return attempt(async () => {
    await client.joinRoom(roomId)
    if (inviterId) {
      await addDirectRoom(client, inviterId, roomId).catch(
        expected('the room is joined, m.direct is a convenience')
      )
    }
  })
}

export async function inviteMember(
  client: MatrixClient,
  roomId: string,
  userId: string
): Promise<Result<RoomManagementError>> {
  const unknown = await findUnknownUser(client, userId)
  if (unknown) return { ok: false, error: unknown }
  const result = await attempt(() => client.invite(roomId, userId))
  if (result.ok || result.error !== 'forbidden') return result
  const membership = client.getRoom(roomId)?.getMember(userId)?.membership
  if (membership === KnownMembership.Ban) return { ok: false, error: 'banned' }
  if (membership === KnownMembership.Join) {
    return { ok: false, error: 'already_member' }
  }
  return result
}
