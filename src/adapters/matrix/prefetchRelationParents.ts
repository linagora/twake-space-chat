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

function missingParents(
  client: MatrixClient,
  roomId: string,
  data: Partial<Pick<MSC3575RoomData, 'timeline'>>
): Set<string> {
  const room = client.getRoom(roomId)
  const events = (data.timeline ?? []).map(raw => new MatrixEvent(raw))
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
