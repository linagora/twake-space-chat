import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type RoomManagement,
  type RoomManagementError
} from '@/application/ports/RoomManagement'
import { type Result } from '@/domain/result'

export type MoveToSpace = (
  roomId: string,
  spaceId: string | null,
  input: InputMethod
) => Promise<Result<RoomManagementError>>

/** « Move to a Space »: the room goes into the space, or out of its space on null. */
export function makeMoveToSpace({
  roomManagement,
  analytics
}: {
  roomManagement: RoomManagement
  analytics: Analytics
}): MoveToSpace {
  return async (roomId, spaceId, input) => {
    if (roomId === spaceId) return { ok: false, error: 'request_failed' }
    const result = await roomManagement.saveRoomSpace(roomId, spaceId)
    analytics.track(
      result.ok
        ? { name: 'room_moved_to_space', roomId, isInSpace: !!spaceId, input }
        : { name: 'room_move_failed', roomId, errorCode: result.error }
    )
    return result
  }
}
