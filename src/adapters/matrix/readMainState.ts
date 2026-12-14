import { type MatrixEvent, type Room } from 'matrix-js-sdk'

import { type TimelineReadState } from '@/domain/readState'

import {
  ASSISTANT_REQUEST_TYPE,
  readAssistantConsent
} from './assistantConsent'
import { readCallCover } from './callLines'
import { isMention, isMessage, listedMentions } from './isShownMessage'
import { ownReadEventIds } from './ownReadReceipt'

/**
 * An unthreaded receipt may sit on an event of a thread (another client puts
 * it on a reaction to a reply), which the main timeline does not hold: it
 * reads the main timeline up to the time of that event. It stops at the first
 * later event: a server with a slow clock must not mark read what follows.
 */
function readUpToIndex(
  room: Room,
  events: readonly MatrixEvent[],
  eventId: string | null
): number {
  const index = events.findIndex(event => event.getId() === eventId)
  if (index !== -1 || eventId === null) return index
  const ts = room.findEventById(eventId)?.getTs()
  if (ts === undefined) return -1
  const after = events.findIndex(event => event.getTs() > ts)
  return after === -1 ? events.length - 1 : after - 1
}

/**
 * The read state of the main timeline, computed by the client: Synapse sends
 * no notification count with sliding sync (it says it can only be right on the
 * client, because of encrypted rooms).
 *
 * Unread: the messages of other people after the read receipt of the user or
 * after their own last message, whichever is later. Only the messages the
 * client holds are counted.
 */
export function readMainState(
  room: Room,
  userId: string,
  /** What this device read a moment ago, whatever the SDK kept (see below). */
  markedEventId: string | null = null,
  /** People the user ignores: their messages count for nothing. */
  isIgnored: (userId: string) => boolean = () => false
): TimelineReadState {
  const events = room.getLiveTimeline().getEvents()
  // A request to bring an assistant in waits for a yes like a mention (D268):
  // the one still standing and not answered by the user, from someone else
  const consent = readAssistantConsent(room)
  const isPendingRequest = (event: MatrixEvent): boolean =>
    event.getType() === ASSISTANT_REQUEST_TYPE &&
    event.getSender() !== userId &&
    consent.requests.some(
      request =>
        request.requesterId === event.getSender() &&
        request.at === event.getTs() &&
        request.assistantId === event.getContent().assistant_id
    ) &&
    !consent.answers.some(
      answer =>
        answer.userId === userId &&
        answer.assistantId === event.getContent().assistant_id &&
        answer.at >= event.getTs()
    )
  // A missed call is read like a message and tells like a mention (D577)
  const { lines, missed: missedCalls } = readCallCover(room, userId, events)
  // A line is read with the room (a receipt may land on it); it counts only
  // as the missed call it carries (D682)
  const isListed = (event: MatrixEvent): boolean =>
    isMessage(event) ||
    isPendingRequest(event) ||
    missedCalls.has(event) ||
    lines.has(event)
  const messages = events.filter(isListed)
  const lastOwnIndex = events.findLastIndex(
    event => isMessage(event) && event.getSender() === userId
  )
  // The SDK drops the local echo of a receipt it cannot order against the
  // one it holds (an older event outside the loaded window, stamped later
  // by another client), and the server may echo the receipt late: the
  // receipt this device sent counts, whichever is further. Searched among
  // every event: another client may put it on a reaction or an edit, and
  // the whole window, old mentions too, would count as unread. Of the
  // receipts of the user, the furthest held counts (D510)
  const receiptIndex = Math.max(
    ...[...ownReadEventIds(room, userId), markedEventId].map(id =>
      readUpToIndex(room, events, id)
    )
  )
  const unread = events
    .slice(Math.max(lastOwnIndex, receiptIndex) + 1)
    .filter(
      event =>
        isListed(event) &&
        (missedCalls.has(event) || !lines.has(event)) &&
        event.getSender() !== userId &&
        !isIgnored(event.getSender() ?? '')
    )

  const requestCount = unread.filter(isPendingRequest).length
  // Counted as a mention, with no message to jump to
  const isUnlisted = (event: MatrixEvent): boolean =>
    isPendingRequest(event) || missedCalls.has(event)
  const mentions = unread.filter(
    event => !isUnlisted(event) && isMention(room, event, userId)
  )
  return {
    unreadCount: unread.length,
    mentionCount: unread.filter(isUnlisted).length + mentions.length,
    latestEventId: messages.at(-1)?.getId() ?? null,
    ...listedMentions(mentions),
    ...(requestCount > 0 ? { requestCount } : {})
  }
}
