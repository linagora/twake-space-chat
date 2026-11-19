import {
  Direction,
  THREAD_RELATION_TYPE,
  ThreadFilterType,
  type IThreadBundledRelationship,
  type MatrixClient,
  type MatrixEvent,
  type Room,
  type Thread
} from 'matrix-js-sdk'
import { type MSC3575RoomData } from 'matrix-js-sdk/lib/sliding-sync'

import { readMainState } from './readMainState'

/** One page is enough: the threads the user takes part in, newest first. */
const THREADS_LIMIT = 10

/**
 * A gap empties the live timeline of every thread the room holds (the SDK
 * resets them with a token nobody follows): a held thread whose latest reply
 * (bundled in its root) is gone, neither the user's nor what they read, has
 * to load its newest page again.
 */
export function shouldReloadThread(
  latest: { event_id: string; sender: string } | undefined,
  isHeld: boolean,
  userId: string,
  readEventId: string | undefined
): boolean {
  return (
    !!latest &&
    !isHeld &&
    latest.sender !== userId &&
    latest.event_id !== readEventId
  )
}

/** What the SDK's own first fetch of a thread does: its newest page. */
async function reloadThread(
  client: MatrixClient,
  thread: Thread
): Promise<void> {
  thread.timelineSet.resetLiveTimeline()
  await client.paginateEventTimeline(thread.liveTimeline, { backwards: true })
}

async function reloadBuriedThreads(
  client: MatrixClient,
  room: Room,
  roots: MatrixEvent[]
): Promise<void> {
  const userId = client.getSafeUserId()
  await Promise.all(
    roots.map(async root => {
      const thread = room.getThread(root.getId() ?? '')
      const latest =
        root.getServerAggregatedRelation<IThreadBundledRelationship>(
          THREAD_RELATION_TYPE.name
        )?.latest_event
      if (
        thread &&
        shouldReloadThread(
          latest,
          !!latest && !!thread.findEventById(latest.event_id),
          userId,
          thread.getReadReceiptForUserId(userId)?.eventId
        )
      ) {
        await reloadThread(client, thread)
      }
    })
  )
}

/** One page of the threads of the room, then the held ones gone stale. */
async function loadThreads(
  client: MatrixClient,
  roomId: string,
  onLoaded: (roomId: string) => void
): Promise<void> {
  const { chunk } = await client.createThreadListMessagesRequest(
    roomId,
    null,
    THREADS_LIMIT,
    Direction.Backward,
    ThreadFilterType.My
  )
  const room = client.getRoom(roomId)
  if (!room) return
  const roots = chunk.map(client.getEventMapper())
  const held = roots.filter(root => room.getThread(root.getId() ?? ''))
  room.processThreadRoots(roots, true)
  try {
    await reloadBuriedThreads(client, room, held)
  } finally {
    // The threads just made are to be read, whatever a reload did
    onLoaded(roomId)
  }
}

/**
 * Sliding sync brings 20 events of a room, and the client only knows the
 * threads of the events it holds: after a gap with something unread, asks the
 * server for the threads of the room the user takes part in (Matrix v1.4
 * `/threads`), which makes the SDK create them, then tells the repository.
 * The unread is the client's: Synapse sends `notification_count` 0 with
 * sliding sync (readMainState).
 * `noteRoomData` keeps the rooms with a gap (`limited`); `flush` runs when
 * the sync response is done, the SDK having made the room and its events by
 * then (its own listener of the room data runs beside ours). Never in a
 * read. One request at a time per room: a gap that comes meanwhile waits for
 * the next flush. A failure is not tried again, the next gap asks again.
 * ponytail: a gap of thread replies alone, with the main timeline read, asks
 * nothing; every gap would ask if that shows up. All the rooms of a response
 * ask at once; a queue if a start with many unread rooms weighs.
 */
export function watchParticipatedThreads(
  client: MatrixClient,
  onLoaded: (roomId: string) => void
): {
  noteRoomData: (roomId: string, data: Partial<MSC3575RoomData>) => void
  flush: () => void
} {
  const gaps = new Set<string>()
  const asking = new Set<string>()
  const load = async (roomId: string): Promise<void> => {
    asking.add(roomId)
    try {
      await loadThreads(client, roomId, onLoaded)
      // eslint-disable-next-line no-restricted-syntax -- expected: the next gap asks again, nothing is lost
    } catch {
      // The next gap asks again
    } finally {
      asking.delete(roomId)
    }
  }
  const ask = (roomId: string): void => {
    if (asking.has(roomId)) {
      gaps.add(roomId)
      return
    }
    const room = client.getRoom(roomId)
    if (room && readMainState(room, client.getSafeUserId()).unreadCount > 0)
      void load(roomId)
  }
  return {
    noteRoomData: (roomId, data) => {
      if (data.limited === true) gaps.add(roomId)
    },
    flush: () => {
      const rooms = [...gaps]
      gaps.clear()
      rooms.forEach(ask)
    }
  }
}
