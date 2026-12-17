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

const THREADS_LIMIT = 10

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

const MAX_IN_FLIGHT = 2

async function reloadThread(
  client: MatrixClient,
  thread: Thread
): Promise<void> {
  thread.timelineSet.resetLiveTimeline()
  await client.paginateEventTimeline(thread.liveTimeline, { backwards: true })
  thread.initialEventsFetched = true
}

const FIRST_FETCH_WAIT_MS = 10_000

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
    onLoaded(roomId)
  }
}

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

export function watchParticipatedThreads(
  client: MatrixClient,
  onLoaded: (roomId: string) => void,
  hasUnread: (room: Room) => boolean = room =>
    readMainState(room, client.getSafeUserId()).unreadCount > 0,
  isHeld: () => boolean = () => false,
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
