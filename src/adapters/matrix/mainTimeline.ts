import {
  Direction,
  type EventTimeline,
  type MatrixEvent,
  type Room
} from 'matrix-js-sdk'

export function mainTimelineOf(
  room: Room,
  from: EventTimeline = room.getLiveTimeline()
): EventTimeline[] {
  let oldest = from
  let before = oldest.getNeighbouringTimeline(Direction.Backward)
  while (before) {
    oldest = before
    before = oldest.getNeighbouringTimeline(Direction.Backward)
  }
  const chain = [oldest]
  let after = oldest.getNeighbouringTimeline(Direction.Forward)
  while (after) {
    chain.push(after)
    after = after.getNeighbouringTimeline(Direction.Forward)
  }
  return chain
}

export const eventsOf = (chain: readonly EventTimeline[]): MatrixEvent[] =>
  chain.flatMap(timeline => timeline.getEvents())

export const mainEventsOf = (room: Room): MatrixEvent[] =>
  eventsOf(mainTimelineOf(room))
