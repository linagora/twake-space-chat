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

/**
 * After a gap (`limited`) the server sends its latest events only. The SDK
 * adds them to the ones held before the gap (its reset is a TODO, matrix-js-sdk
 * 43 `sliding-sync-sdk.ts` processRoomData) and takes the new token: the older
 * pages land above both, or are never asked once the creation is held. The
 * main timeline starts afresh instead; the pages bring the rest.
 *
 * `emitPromised` is wrapped, not listened to: it ends once the SDK has read the
 * room, whatever threw there, and the messages not sent yet come back then,
 * after the received ones.
 *
 * Used by: startMatrixChat, before the sync starts.
 */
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

/** Not one already sent: the sync or a page brings it, at its place. */
const isUnsent = (event: MatrixEvent): boolean =>
  event.isSending() &&
  event.status !== EventStatus.SENT &&
  event.status !== EventStatus.CANCELLED

/** Whether none of the received events is held: what lies between was missed. */
function leavesGap(room: Room, data: MSC3575RoomData): boolean {
  const set = room.getUnfilteredTimelineSet()
  const chain = mainTimelineOf(room)
  return !data.timeline.some(({ event_id: eventId }) => {
    const event = room.findEventById(eventId)
    // None for a reply, held in its thread; a jump not joined yet is no overlap
    const timeline = set.getTimelineForEvent(eventId)
    return (
      !!event && !event.isSending() && (!timeline || chain.includes(timeline))
    )
  })
}

/** Resets the main timeline if the data leaves a gap; the unsent messages it held. */
function startAfresh(room: Room | null, data: MSC3575RoomData): MatrixEvent[] {
  if (!room || !data.limited) return []
  const events = [...room.getLiveTimeline().getEvents()]
  if (events.length === 0 || !leavesGap(room, data)) return []
  const set = room.getUnfilteredTimelineSet()
  const forgotten = set.getTimelines()
  // Not `room.resetLiveTimeline`: it asks a page for every thread
  set.resetLiveTimeline(data.prev_batch)
  forgotten.forEach(detach)
  return events.filter(isUnsent)
}

/**
 * A page asked before the reset still lands in its forgotten timeline: never
 * in the set, where a later page would join it to the new one.
 */
function detach(timeline: EventTimeline): void {
  const orphans = new EventTimelineSet(timeline.getTimelineSet().room, {
    timelineSupport: true
  })
  timeline.getTimelineSet = () => orphans
}

function restore(
  client: MatrixClient,
  roomId: string,
  unsent: readonly MatrixEvent[]
): void {
  const set = client.getRoom(roomId)?.getUnfilteredTimelineSet()
  // Sent, cancelled or echoed by the server meanwhile: no longer to restore
  for (const event of unsent.filter(isUnsent)) {
    set?.addEventToTimeline(event, set.getLiveTimeline(), {
      toStartOfTimeline: false,
      fromCache: true,
      addToState: false
    })
  }
}
