import {
  ClientEvent,
  Direction,
  EventTimeline,
  KnownMembership,
  type MatrixClient,
  type Room
} from 'matrix-js-sdk'
import {
  SlidingSyncEvent,
  type SlidingSync
} from 'matrix-js-sdk/lib/sliding-sync'

import { ignoreExpected } from '@/domain/expected'

const CREATE = 'm.room.create'
/** Asked again until the server has the members: up to 30 minutes. */
const MEMBERS_RETRY_MS = 30_000
export const MEMBERS_TRIES = 60

/**
 * Right after the join of a room of another server, Synapse sends the join
 * alone, not `limited`, with a `prev_batch`; it fetches the members after
 * the join (faster joins) and counts the user alone (two federated Synapse,
 * 2026-11-05).
 * - History: the SDK keeps the token of a limited room only, so the history
 *   before the join would never be read. The token is noted with the room
 *   data and given to the room once the SDK stores it.
 * - Members: Synapse never sends the room again once it has them all
 *   (sliding sync has no step for it, unlike `/sync`): `/joined_members`
 *   answers once it has them, asked again while a proxy cuts the wait.
 *   ponytail: remove once Synapse sends the room again (D581,
 *   element-hq/synapse#20484).
 */
export function catchUpRemoteJoin(
  client: MatrixClient,
  slidingSync: SlidingSync,
  retryMs = MEMBERS_RETRY_MS
): void {
  const tokens = new Map<string, string>()
  // The SDK keeps the token of a limited room itself, and adds the events
  // before it says the room is stored: both are read there
  slidingSync.on(SlidingSyncEvent.RoomData, (roomId, data) => {
    if (data.prev_batch) tokens.set(roomId, data.prev_batch)
    else tokens.delete(roomId)
  })
  client.on(ClientEvent.Room, room => {
    const token = tokens.get(room.roomId)
    tokens.delete(room.roomId)
    const timeline = room.getLiveTimeline()
    if (
      !token ||
      timeline.getPaginationToken(Direction.Backward) !== null ||
      timeline.getEvents().some(event => event.getType() === CREATE)
    )
      return
    timeline.setPaginationToken(token, Direction.Backward)
    void countMembers(client, room, retryMs)
  })
}

async function countMembers(
  client: MatrixClient,
  room: Room,
  retryMs: number
): Promise<void> {
  for (let tries = 0; tries < MEMBERS_TRIES; tries += 1) {
    if (room.getMyMembership() !== (KnownMembership.Join as string)) return
    try {
      const { joined } = await client.getJoinedRoomMembers(room.roomId)
      room
        .getLiveTimeline()
        .getState(EventTimeline.FORWARDS)
        ?.setJoinedMemberCount(Object.keys(joined).length)
      return
    } catch (error) {
      ignoreExpected(
        error,
        'a proxy cuts the wait for the members (504), asked again later'
      )
      await new Promise(resolve => setTimeout(resolve, retryMs))
    }
  }
}
