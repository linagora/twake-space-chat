import {
  Direction,
  THREAD_RELATION_TYPE,
  ThreadEvent,
  ThreadFilterType,
  type IThreadBundledRelationship,
  type MatrixClient,
  type MatrixEvent,
  type Room,
  type Thread
} from 'matrix-js-sdk'
import { type MSC3575RoomData } from 'matrix-js-sdk/lib/sliding-sync'

import { ignoreExpected } from '@/domain/expected'

import { readMainState } from './readMainState'

/** One page is enough: the threads the user takes part in, newest first. */
const THREADS_LIMIT = 10

/**
 * Whether a thread of `/threads` may hold something unread, the one decision
 * before any request: its latest reply (bundled in its root) exists, is not
 * held by the client, is not the user's, and is not the event of the user's
 * own receipt of the thread. A thread that fails it is left alone: the SDK
 * would fetch its root and a page for nothing.
 */
export function mayHaveUnreadReply(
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

/** Requests of `/threads` at once. */
const MAX_IN_FLIGHT = 2

/** What the SDK's own first fetch of a thread does: its newest page. */
async function reloadThread(
  client: MatrixClient,
  thread: Thread
): Promise<void> {
  thread.timelineSet.resetLiveTimeline()
  await client.paginateEventTimeline(thread.liveTimeline, { backwards: true })
  // Its newest page is held, as after the SDK's own first fetch: a thread
  // whose first fetch failed is not waited for again at the next gap
  thread.initialEventsFetched = true
}

/** How long a first fetch of the SDK is waited for before loading anyway. */
const FIRST_FETCH_WAIT_MS = 10_000

/**
 * The end of the first fetch of the thread, or a while later. The thread
 * says `Update` for more than that end (a redacted reply, an edit), and a
 * failed fetch says nothing the client can read: only the delay ends it.
 */
function firstFetchEnd(thread: Thread): Promise<void> {
  return new Promise(resolve => {
    const done = (): void => {
      clearTimeout(timer)
      thread.off(ThreadEvent.Update, look)
      resolve()
    }
    const look = (): void => {
      if (thread.initialEventsFetched) done()
    }
    const timer = setTimeout(done, FIRST_FETCH_WAIT_MS)
    thread.on(ThreadEvent.Update, look)
  })
}

/**
 * A held thread that misses its latest reply loads its newest page again.
 * One still in its first fetch is the SDK's: a second page beside its own
 * leaves the timeline empty, whichever answers last. That fetch is waited
 * for, 10 s at most (the SDK never tries a failed one again), then the
 * thread is looked at again.
 */
async function reloadIfStale(
  client: MatrixClient,
  room: Room,
  root: MatrixEvent
): Promise<void> {
  const thread = room.getThread(root.getId() ?? '')
  const latestId = root.getServerAggregatedRelation<IThreadBundledRelationship>(
    THREAD_RELATION_TYPE.name
  )?.latest_event.event_id
  if (!thread || !latestId) return
  if (!thread.initialEventsFetched) await firstFetchEnd(thread)
  if (!thread.findEventById(latestId)) await reloadThread(client, thread)
}

/**
 * The roots worth loading. The receipt of a thread the room holds is on the
 * thread; for one it does not hold, the SDK keeps them in
 * `cachedThreadReadReceipts`, in the order they came: the last of the user is
 * the latest.
 */
function unreadRoots(
  room: Room,
  userId: string,
  roots: MatrixEvent[]
): MatrixEvent[] {
  return roots.filter(root => {
    const id = root.getId() ?? ''
    const thread = room.getThread(id)
    const latest = root.getServerAggregatedRelation<IThreadBundledRelationship>(
      THREAD_RELATION_TYPE.name
    )?.latest_event
    const readEventId = thread
      ? thread.getReadReceiptForUserId(userId)?.eventId
      : room.cachedThreadReadReceipts
          .get(id)
          ?.findLast(receipt => receipt.userId === userId)?.eventId
    return mayHaveUnreadReply(
      latest,
      !!latest && !!thread?.findEventById(latest.event_id),
      userId,
      readEventId
    )
  })
}

/** One page of the threads of the room: the new ones made, the stale ones loaded again. */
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
  const roots = unreadRoots(
    room,
    client.getSafeUserId(),
    chunk.map(client.getEventMapper())
  )
  const held = roots.filter(root => room.getThread(root.getId() ?? ''))
  const fresh = roots.filter(root => !room.getThread(root.getId() ?? ''))
  if (fresh.length) room.processThreadRoots(fresh, true)
  try {
    await Promise.all(held.map(root => reloadIfStale(client, room, root)))
  } finally {
    // The threads just made are to be read, whatever a reload did
    onLoaded(roomId)
  }
}

/**
 * The requests of the rooms, `MAX_IN_FLIGHT` at once: a room leaves the queue
 * when a request comes back, success or failure, and its unread is read then.
 * A room already waiting is not queued twice.
 */
function loadQueue(
  client: MatrixClient,
  hasUnread: (room: Room) => boolean,
  onLoaded: (roomId: string) => void
): {
  isAsking: (roomId: string) => boolean
  enqueue: (roomId: string, first: boolean) => void
  pump: () => void
} {
  const asking = new Set<string>()
  const queue: string[] = []
  const start = (roomId: string): void => {
    try {
      const room = client.getRoom(roomId)
      if (room && hasUnread(room)) void load(roomId)
    } catch (error) {
      ignoreExpected(
        error,
        'a room that cannot be read asks nothing, the next gap asks again'
      )
      // The next gap asks again
    }
  }
  const pump = (): void => {
    while (asking.size < MAX_IN_FLIGHT && queue.length) {
      start(queue.shift() ?? '')
    }
  }
  // The slot is held until the whole load of the room is over
  const load = async (roomId: string): Promise<void> => {
    asking.add(roomId)
    try {
      await loadThreads(client, roomId, onLoaded)
    } catch (error) {
      ignoreExpected(error, 'the next gap asks again, nothing is lost')
      // The next gap asks again
    } finally {
      asking.delete(roomId)
      pump()
    }
  }
  return {
    isAsking: roomId => asking.has(roomId),
    enqueue: (roomId, first) => {
      if (!queue.includes(roomId))
        queue.splice(first ? 0 : queue.length, 0, roomId)
    },
    pump
  }
}

/**
 * Sliding sync brings 20 events of a room, and the client only knows the
 * threads of the events it holds: after a gap with something unread, asks the
 * server for the threads of the room the user takes part in (Matrix v1.4
 * `/threads`), which makes the SDK create them, then tells the repository.
 * The unread is the client's: Synapse sends `notification_count` 0 with
 * sliding sync (readMainState).
 * Only the threads that may be unread are made or loaded again
 * (`mayHaveUnreadReply`): a read one costs no request, so a buried thread
 * already read stays unknown to the client.
 * `noteRoomData` keeps the rooms with a gap (`limited`); `flush` runs at the
 * very end of the sync response (the extension of `watchResponses`, after the
 * receipts), the SDK having made the room and its events by then. Never in a
 * read. One request at a time per room: a gap that comes meanwhile waits for
 * the next flush. A failure is not tried again, the next gap asks again.
 * The rooms wait in a queue, at most `MAX_IN_FLIGHT` requests at once, the
 * next room leaving when a request comes back. The room the user has open
 * goes first; while the room list still widens (`isHeld`) the other gaps are
 * kept, so that a start-up does not send them all before the list is known.
 * The unread is read when a room leaves the queue.
 * ponytail: a gap of thread replies alone, with the main timeline read, asks
 * nothing; every gap would ask if that shows up.
 */
export function watchParticipatedThreads(
  client: MatrixClient,
  onLoaded: (roomId: string) => void,
  /** The unread of the main timeline as the app counts it (marks, ignored). */
  hasUnread: (room: Room) => boolean = room =>
    readMainState(room, client.getSafeUserId()).unreadCount > 0,
  /** The room list still widens: the gaps wait. */
  isHeld: () => boolean = () => false,
  /** The room the user has open is never held, and goes first. */
  isOpen: (roomId: string) => boolean = () => false
): {
  noteRoomData: (roomId: string, data: Partial<MSC3575RoomData>) => void
  flush: () => void
} {
  const gaps = new Set<string>()
  const loads = loadQueue(client, hasUnread, onLoaded)
  const ask = (roomId: string): void => {
    const open = isOpen(roomId)
    if (loads.isAsking(roomId) || (!open && isHeld())) gaps.add(roomId)
    else loads.enqueue(roomId, open)
  }
  return {
    noteRoomData: (roomId, data) => {
      if (data.limited === true) gaps.add(roomId)
    },
    flush: () => {
      const rooms = [...gaps]
      gaps.clear()
      rooms.forEach(roomId => {
        try {
          ask(roomId)
        } catch (error) {
          ignoreExpected(
            error,
            'the end of a sync response must not fail for one room'
          )
          // A room that cannot be read asks nothing: the next gap asks again
        }
      })
      loads.pump()
    }
  }
}
