import { type MatrixClient } from 'matrix-js-sdk'
import { type MSC3575SlidingSyncRequest } from 'matrix-js-sdk/lib/sliding-sync'

/**
 * A connection of its own: a list on the sync of the client would make the
 * SDK build a whole room for every room of the account. Without extensions,
 * it takes no to-device message from the sync of the client.
 */
export const ROOM_INDEX_CONNECTION = 'room-index'

/** How many rooms, by last message, the list must hold (D503). */
export const CATCH_UP_SIZE = 100

/**
 * Every room of the account with its `bump_stamp`: the last message, which
 * the server does not sort by (MSC4186 « Activity ordering »). No timeline,
 * no state: none of these rooms is shown from here.
 */
export async function fetchRoomIndex(
  client: Pick<MatrixClient, 'slidingSync'>,
  count: number
): Promise<ReadonlyMap<string, number>> {
  const request: MSC3575SlidingSyncRequest & { conn_id: string } = {
    conn_id: ROOM_INDEX_CONNECTION,
    lists: {
      index: { ranges: [[0, count - 1]], timeline_limit: 0, required_state: [] }
    }
  }
  const response = await client.slidingSync(request)
  return new Map(
    Object.entries(response.rooms).flatMap(([roomId, room]) =>
      room.bump_stamp === undefined ? [] : [[roomId, room.bump_stamp] as const]
    )
  )
}

/**
 * The rooms of the first `size` by last message that the sync of the client
 * has not brought: the server keeps the rooms of the last event, of any type,
 * and a bot renamed in many rooms pushes a recent chat out of its window.
 */
export function pickCatchUpRooms(
  index: ReadonlyMap<string, number>,
  known: (roomId: string) => boolean,
  size = CATCH_UP_SIZE
): string[] {
  return [...index]
    .sort(([, a], [, b]) => b - a)
    .slice(0, size)
    .map(([roomId]) => roomId)
    .filter(roomId => !known(roomId))
}
