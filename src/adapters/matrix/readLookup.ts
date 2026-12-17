import { RelationType, type MatrixEvent, type Room } from 'matrix-js-sdk'

import { mainEventsOf } from './mainTimeline'
import { makeIsReadByOthers } from './messageReaders'
import { redactionsInFlight } from './redactionsInFlight'

export interface ReadLookup {
  findEvent(eventId: string): MatrixEvent | undefined
  referencesTo(eventId: string): readonly MatrixEvent[]
  isReadByOthers(event: MatrixEvent): boolean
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
    findEvent: eventId => byId.get(eventId) ?? room.findEventById(eventId),
    referencesTo: eventId => references.get(eventId) ?? [],
    isReadByOthers,
    isBeingRedacted: eventId => inFlight.has(eventId)
  }
}
