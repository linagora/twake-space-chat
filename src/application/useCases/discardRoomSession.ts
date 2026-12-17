import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type DiscardSessionError,
  type Encryption
} from '@/application/ports/Encryption'
import { type Result } from '@/domain/result'

export type DiscardRoomSession = (
  roomId: string,
  input: InputMethod
) => Promise<Result<DiscardSessionError>>

export function makeDiscardRoomSession(deps: {
  encryption: Encryption
  analytics: Analytics
}): DiscardRoomSession {
  const { encryption, analytics } = deps

  return async (roomId, input) => {
    const result = await encryption.saveSessionDiscard(roomId)
    analytics.track(
      result.ok
        ? { name: 'room_session_discarded', roomId, input }
        : {
            name: 'room_session_discard_failed',
            roomId,
            errorCode: result.error
          }
    )
    return result
  }
}
