import { ClientEvent, Direction, type MatrixClient } from 'matrix-js-sdk'
import {
  SlidingSyncEvent,
  type SlidingSync
} from 'matrix-js-sdk/lib/sliding-sync'

const CREATE = 'm.room.create'

/**
 * Right after the join of a room of another server, Synapse sends the join
 * alone, not `limited`, with a `prev_batch`: the SDK keeps the token of a
 * limited room only, so the history before the join would never be read
 * (two federated Synapse, 2026-11-05). The token is noted with the room
 * data and given to the room once the SDK stores it.
 */
export function keepHistoryToken(
  client: MatrixClient,
  slidingSync: SlidingSync
): void {
  const tokens = new Map<string, string>()
  slidingSync.on(SlidingSyncEvent.RoomData, (roomId, data) => {
    if (
      data.initial &&
      !data.limited &&
      data.prev_batch &&
      !data.timeline.some(event => event.type === CREATE)
    )
      tokens.set(roomId, data.prev_batch)
    else tokens.delete(roomId)
  })
  client.on(ClientEvent.Room, room => {
    const token = tokens.get(room.roomId)
    tokens.delete(room.roomId)
    const timeline = room.getLiveTimeline()
    if (
      token &&
      timeline.getPaginationToken(Direction.Backward) === null &&
      !timeline.getEvents().some(event => event.getType() === CREATE)
    )
      timeline.setPaginationToken(token, Direction.Backward)
  })
}
