import { MatrixEvent, type MatrixClient } from 'matrix-js-sdk'
import {
  type MSC3575RoomData,
  type SlidingSync,
  SlidingSyncEvent,
  SlidingSyncState
} from 'matrix-js-sdk/lib/sliding-sync'

import { expected } from '@/domain/expected'
import { ignoreExpected } from '@/domain/expected'

type FetchedEvent = ReturnType<MatrixClient['fetchRoomEvent']>

/**
 * Asks the parents of the relations (reactions, edits, references) that are
 * not loaded all together, as soon as a sliding sync response arrives.
 * matrix-js-sdk 43 asks them one after the other: `Room.addLiveEvents` awaits
 * each one (`models/room.ts` 3138) and `SlidingSync.start` awaits each room
 * (`sliding-sync.ts` 678), so 35 of them held the room list for seconds.
 *
 * How it works: `RequestFinished` comes before the SDK reads the rooms
 * (`sliding-sync.ts` 653). The requests start there, and `fetchRoomEvent` is
 * wrapped: the loop of the SDK, unchanged, takes each started request once. A
 * failed one is asked again, once. What is left is dropped when the rooms are
 * read (`Complete`), or at the next response: a later read of the same event
 * goes to the server.
 *
 * Used by: startMatrixChat, before the sync starts.
 *
 * ponytail: no cap on the requests. Synapse `develop` has no rate limit on
 * this path (the proxy in front of it was not checked): add one if a server
 * answers 429.
 * To re-evaluate with matrix-js-sdk 44, which skips this fetch for the
 * `fromCache` events (matrix-js-sdk PR 5543): drop this file if the room list
 * no longer waits for it.
 */
export function prefetchRelationParents(
  client: MatrixClient,
  slidingSync: SlidingSync
): void {
  const started = new Map<string, FetchedEvent>()
  const keyOf = (roomId: string, eventId: string): string =>
    `${roomId} ${eventId}`
  const fetchEvent = client.fetchRoomEvent.bind(client)

  client.fetchRoomEvent = (roomId, eventId) => {
    const key = keyOf(roomId, eventId)
    const request = started.get(key)
    if (!request) return fetchEvent(roomId, eventId)
    started.delete(key)
    return request.catch((error: unknown) => {
      ignoreExpected(error, 'asked again, whose own error reaches the caller')
      return fetchEvent(roomId, eventId)
    })
  }

  // Async: an id the SDK cannot write in a URL rejects, never throws in the
  // loop of the sync
  const startRequest = async (roomId: string, eventId: string): FetchedEvent =>
    fetchEvent(roomId, eventId)

  slidingSync.on(SlidingSyncEvent.Lifecycle, (state, response) => {
    started.clear()
    if (state !== SlidingSyncState.RequestFinished || !response) return
    for (const [roomId, data] of Object.entries(response.rooms)) {
      for (const parentId of missingParents(client, roomId, data)) {
        const request = startRequest(roomId, parentId)
        request.catch(
          expected(
            'whoever takes the request asks again; one nobody takes is no error'
          )
        )
        started.set(keyOf(roomId, parentId), request)
      }
    }
  })
}

/**
 * The parents `Room.addLiveEvents` would ask for: `Room.eventShouldLiveIn`
 * (`models/room.ts` 2383) finds no place for their relation. One too many is
 * a wasted request, one too few is asked by the SDK as before.
 */
function missingParents(
  client: MatrixClient,
  roomId: string,
  // The server leaves out a timeline it has nothing to send for
  data: Partial<Pick<MSC3575RoomData, 'timeline'>>
): Set<string> {
  const room = client.getRoom(roomId)
  const events = (data.timeline ?? []).map(raw => new MatrixEvent(raw))
  // In the batch, or the root of a thread of the batch
  const placed = new Set(
    events.flatMap(event => [event.getId(), event.threadRootId])
  )
  const parents = events
    .filter(
      event =>
        event.isRelation() &&
        !event.isState() &&
        event.threadRootId === undefined
    )
    .map(event => event.relationEventId)
    // Sent by anyone: the id may be no string
    .filter(id => typeof id === 'string')
    .filter(id => !placed.has(id) && !room?.findEventById(id))
  return new Set(parents)
}
