/**
 * The time a room takes to open, as a measure of the page (DevTools,
 * Performance, Timings): from the route naming the room to its first message
 * bubble on screen, or its empty state.
 */
export const ROOM_OPEN_START_MARK = 'twake-chat:room-open-start'
export const ROOM_OPEN_MEASURE = 'twake-chat:room-open'

let startedFor: string | null = null
let isPending = false
let onMeasured: ((durationMs: number) => void) | null = null

/** Called while the route renders, so the render of the room is counted. */
export function markRoomOpenStart(roomId: string): void {
  if (roomId === '' || roomId === startedFor) return
  startedFor = roomId
  isPending = true
  performance.clearMarks(ROOM_OPEN_START_MARK)
  performance.mark(ROOM_OPEN_START_MARK)
}

/** Called once the room shows its first message, or its empty state. */
export function markRoomOpenShown(roomId: string): void {
  if (!isPending || roomId !== startedFor) return
  isPending = false
  performance.clearMeasures(ROOM_OPEN_MEASURE)
  const { duration } = performance.measure(ROOM_OPEN_MEASURE, {
    start: ROOM_OPEN_START_MARK
  })
  onMeasured?.(duration)
}

/** The one listener of the measures (analytics); null stops it. */
export function listenRoomOpen(
  listener: ((durationMs: number) => void) | null
): void {
  onMeasured = listener
}
