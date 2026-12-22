import { type MatrixEvent, type Room } from 'matrix-js-sdk'

import { type TimelineReadState } from '@/domain/readState'

import {
  ASSISTANT_REQUEST_TYPE,
  readAssistantConsent
} from './assistantConsent'
import { readCallCover } from './callLines'
import { isMention, isMessage, listedMentions } from './isShownMessage'
import { ownReadEventIds } from './ownReadReceipt'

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

export function readMainState(
  room: Room,
  userId: string,
  markedEventId: string | null = null,
  isIgnored: (userId: string) => boolean = () => false
): TimelineReadState {
  const events = room.getLiveTimeline().getEvents()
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
  const { lines, missed: missedCalls } = readCallCover(room, userId, events)
  const isListed = (event: MatrixEvent): boolean =>
    isMessage(event) ||
    isPendingRequest(event) ||
    missedCalls.has(event) ||
    lines.has(event)
  const messages = events.filter(isListed)
  const lastOwnIndex = events.findLastIndex(
    event => isMessage(event) && event.getSender() === userId
  )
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
