import {
  EventStatus,
  EventTimelineSet,
  type EventTimeline,
  type MatrixClient,
  type MatrixEvent,
  type Room
} from 'matrix-js-sdk'
import {
  type MSC3575RoomData,
  type SlidingSync,
  type SlidingSyncEvent
} from 'matrix-js-sdk/lib/sliding-sync'

import { mainTimelineOf } from './mainTimeline'

type EmitRoomData = (
  event: SlidingSyncEvent.RoomData,
  roomId: string,
  data: MSC3575RoomData
) => Promise<boolean>

export function resetOnGap(
  client: MatrixClient,
  slidingSync: SlidingSync
): void {
  const emit: EmitRoomData = slidingSync.emitPromised.bind(slidingSync)
  const emitAfterReset: EmitRoomData = async (event, roomId, data) => {
    const unsent = startAfresh(client.getRoom(roomId), data)
    try {
      return await emit(event, roomId, data)
    } finally {
      restore(client, roomId, unsent)
    }
  }
  slidingSync.emitPromised = emitAfterReset
}

const isUnsent = (event: MatrixEvent): boolean =>
  event.isSending() &&
  event.status !== EventStatus.SENT &&
  event.status !== EventStatus.CANCELLED

function leavesGap(room: Room, data: MSC3575RoomData): boolean {
  const set = room.getUnfilteredTimelineSet()
  const chain = mainTimelineOf(room)
  return !data.timeline.some(({ event_id: eventId }) => {
    const event = room.findEventById(eventId)
    const timeline = set.getTimelineForEvent(eventId)
    return (
      !!event && !event.isSending() && (!timeline || chain.includes(timeline))
    )
  })
}

function startAfresh(room: Room | null, data: MSC3575RoomData): MatrixEvent[] {
  if (!room || !data.limited) return []
  const events = [...room.getLiveTimeline().getEvents()]
  if (events.length === 0 || !leavesGap(room, data)) return []
  const set = room.getUnfilteredTimelineSet()
  const forgotten = set.getTimelines()
  set.resetLiveTimeline(data.prev_batch)
  forgotten.forEach(detach)
  return events.filter(isUnsent)
}

function detach(timeline: EventTimeline): void {
  const orphans = new EventTimelineSet(timeline.getTimelineSet().room)
  timeline.getTimelineSet = () => orphans
}

function restore(
  client: MatrixClient,
  roomId: string,
  unsent: readonly MatrixEvent[]
): void {
  const set = client.getRoom(roomId)?.getUnfilteredTimelineSet()
  for (const event of unsent.filter(isUnsent)) {
    set?.addEventToTimeline(event, set.getLiveTimeline(), {
      toStartOfTimeline: false,
      fromCache: true,
      addToState: false
    })
  }
}
