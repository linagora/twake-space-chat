import {
  RelationType,
  THREAD_RELATION_TYPE,
  type MatrixEvent,
  type Room
} from 'matrix-js-sdk'

import { type TimelineReadState } from '@/domain/readState'

import { isPollStart } from './polls'
import { pushActionsWithoutMaster } from './pushActionsWithoutMaster'

export function isShownMessage(event: MatrixEvent): boolean {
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

export const isInMainTimeline = (event: MatrixEvent): boolean =>
  event.threadRootId === undefined ||
  event.threadRootId === event.getId() ||
  (event.replyEventId !== undefined &&
    !event.isRelation(THREAD_RELATION_TYPE.name))

export function isMessage(event: MatrixEvent): boolean {
  return isShownMessage(event) && isInMainTimeline(event)
}

export function isMention(
  room: Room,
  event: MatrixEvent,
  userId: string
): boolean {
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
