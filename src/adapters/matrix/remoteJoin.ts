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
const MEMBERS_RETRY_MS = 30_000
export const MEMBERS_TRIES = 60

export function catchUpRemoteJoin(
  client: MatrixClient,
  slidingSync: SlidingSync,
  retryMs = MEMBERS_RETRY_MS
): void {
  const tokens = new Map<string, string>()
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
