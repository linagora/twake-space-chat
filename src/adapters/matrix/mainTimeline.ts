import {
  Direction,
  type EventTimeline,
  type MatrixEvent,
  type Room
} from 'matrix-js-sdk'

/**
 * The main timeline as a chain: the live timeline and the ones a jump
 * (`/context`) left next to it, oldest first. Pages that meet an event of
 * the neighbour continue in it, so the live timeline alone no longer holds
 * the pages once a jump was made. Without a jump the chain is `[live]`;
 * from a timeline not joined to the live one yet, it stops short of it.
 */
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

/** The events of a chain, oldest first. */
export const eventsOf = (chain: readonly EventTimeline[]): MatrixEvent[] =>
  chain.flatMap(timeline => timeline.getEvents())

/** The events of the main timeline a view reads when it follows no jump. */
export const mainEventsOf = (room: Room): MatrixEvent[] =>
  eventsOf(mainTimelineOf(room))
