import { RelationType, type MatrixEvent, type Room } from 'matrix-js-sdk'

import { mainEventsOf } from './mainTimeline'
import { makeIsReadByOthers } from './messageReaders'
import { redactionsInFlight } from './redactionsInFlight'

/**
 * What the messages of one room read from one another, indexed once for a
 * whole read: the SDK scans the timeline (then the threads) for each one.
 */
export interface ReadLookup {
  findEvent(eventId: string): MatrixEvent | undefined
  /** The events that refer to this one (a poll's responses and end). */
  referencesTo(eventId: string): readonly MatrixEvent[]
  isReadByOthers(event: MatrixEvent): boolean
  /** A redaction of the user is on its way for this event. */
  isBeingRedacted(eventId: string): boolean
}

export function makeReadLookup(
  room: Room,
  userId: string,
  events: readonly MatrixEvent[] = mainEventsOf(room)
): ReadLookup {
  const byId = new Map<string, MatrixEvent>()
  const references = new Map<string, MatrixEvent[]>()
  for (const event of events) {
    const id = event.getId()
    if (id) byId.set(id, event)
    const target = event.getRelation()?.event_id
    if (
      target &&
      event.isRelation(RelationType.Reference) &&
      !event.isRedacted()
    ) {
      references.set(target, [...(references.get(target) ?? []), event])
    }
  }
  const isReadByOthers = makeIsReadByOthers(room, userId, events)
  const inFlight = redactionsInFlight(events)
  return {
    // An event of a thread is not in the live timeline: the SDK finds it
    findEvent: eventId => byId.get(eventId) ?? room.findEventById(eventId),
    referencesTo: eventId => references.get(eventId) ?? [],
    isReadByOthers,
    isBeingRedacted: eventId => inFlight.has(eventId)
  }
}
