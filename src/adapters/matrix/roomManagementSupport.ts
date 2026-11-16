import { MatrixError } from 'matrix-js-sdk'

import { type RoomManagementError } from '@/application/ports/RoomManagement'
import { type Result } from '@/domain/result'

/**
 * The servers to join a room through: those of its link, the one of its
 * address or older id, then this one. A room id has no server since room
 * version 12: only the link names one.
 */
export function viaFor(
  id: string,
  ownServer: string | null,
  linked: readonly string[] = []
): string[] {
  const colon = id.indexOf(':')
  const named = colon === -1 ? null : id.slice(colon + 1)
  return [
    ...new Set([...linked, named, ownServer].filter(server => server !== null))
  ]
}

export function toError(error: unknown): RoomManagementError {
  if (error instanceof MatrixError) {
    // The address of a new Broadcast belongs to another room
    if (error.errcode === 'M_ROOM_IN_USE') return 'address_taken'
    // Synapse FederationDeniedError is a 403 M_FORBIDDEN « Federation denied with <server>. »
    if (error.errcode === 'M_INVITE_BLOCKED') return 'invite_rejected'
    if (
      error.errcode === 'M_FORBIDDEN' &&
      String(error.data.error).startsWith('Federation denied')
    ) {
      return 'federation_restricted'
    }
    if (error.httpStatus === 403) return 'forbidden'
    if (error.httpStatus === 404) return 'not_found'
  }
  return 'request_failed'
}

export async function attempt(
  run: () => Promise<unknown>
): Promise<Result<RoomManagementError>> {
  try {
    await run()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: toError(error) }
  }
}
