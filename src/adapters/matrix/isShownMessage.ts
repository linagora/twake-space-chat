import { RelationType, type MatrixEvent } from 'matrix-js-sdk'

import { isPollStart } from './polls'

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
// a thread stays in it (the SDK gives it its own id as root)
export const isInMainTimeline = (event: MatrixEvent): boolean =>
  event.threadRootId === undefined || event.threadRootId === event.getId()

export function isMessage(event: MatrixEvent): boolean {
  return isShownMessage(event) && isInMainTimeline(event)
}

/** The user is named in the message, or the whole room is (`@room`). */
export function isMention(event: MatrixEvent, userId: string): boolean {
  const mentions: unknown = event.getContent()['m.mentions']
  if (typeof mentions !== 'object' || mentions === null) return false
  const { user_ids: userIds, room } = mentions as {
    user_ids?: unknown
    room?: unknown
  }
  return room === true || (Array.isArray(userIds) && userIds.includes(userId))
}
