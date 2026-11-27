import {
  RelationType,
  THREAD_RELATION_TYPE,
  type MatrixEvent,
  type Room
} from 'matrix-js-sdk'

import { type TimelineReadState } from '@/domain/readState'

import { isPollStart } from './polls'
import { pushActionsWithoutMaster } from './pushActionsWithoutMaster'

/**
 * A message the user sees: not a reaction, not the edit of another one (the
 * SDK applies it to the message it replaces), not deleted. Counted as unread
 * and shown as the last reply of a thread. A poll is one (D54); its votes and
 * its end are references to it, never messages, even still encrypted.
 */
export function isShownMessage(event: MatrixEvent): boolean {
  // An event not decrypted (yet) is still the message of somebody
  const type = event.getType()
  return (
    (type === 'm.room.message' ||
      type === 'm.room.encrypted' ||
      isPollStart(event)) &&
    !event.isRedacted() &&
    !event.isRelation(RelationType.Replace) &&
    !event.isRelation(RelationType.Reference)
  )
}

// A thread reply belongs to its thread, not to the main timeline; the root of
// a thread stays in it (the SDK gives it its own id as root). A plain reply,
// without the `m.thread` relation, is in the main timeline (spec, threading)
// even when the SDK also files it under the thread of the event it quotes.
export const isInMainTimeline = (event: MatrixEvent): boolean =>
  event.threadRootId === undefined ||
  event.threadRootId === event.getId() ||
  (event.replyEventId !== undefined &&
    !event.isRelation(THREAD_RELATION_TYPE.name))

export function isMessage(event: MatrixEvent): boolean {
  return isShownMessage(event) && isInMainTimeline(event)
}

/**
 * The message highlights the user: the `highlight` tweak of the push rules
 * (spec, push rules), as every Matrix client reads it. It covers the
 * intentional mentions (`m.mentions`), `@room` from whoever the power levels
 * allow, keywords and the mentions of clients and bridges without
 * `m.mentions`; a room set to nothing tells none (D22).
 */
export function isMention(
  room: Room,
  event: MatrixEvent,
  userId: string
): boolean {
  // The rules come with the first sync: until then, the intentional mentions
  if (!room.client.pushRules) return mentionsUser(event, userId)
  return pushActionsWithoutMaster(room.client, event).tweaks.highlight === true
}

function mentionsUser(event: MatrixEvent, userId: string): boolean {
  const mentions: unknown = event.getContent()['m.mentions']
  if (typeof mentions !== 'object' || mentions === null) return false
  const { user_ids: userIds, room } = mentions as {
    user_ids?: unknown
    room?: unknown
  }
  return room === true || (Array.isArray(userIds) && userIds.includes(userId))
}

/** The unread mentions of a read state, in timeline order; no field for none. */
export function listedMentions(
  events: readonly MatrixEvent[]
): Pick<TimelineReadState, 'mentions'> {
  if (events.length === 0) return {}
  return {
    mentions: events.map(event => ({
      eventId: event.getId() ?? '',
      at: event.getTs()
    }))
  }
}
