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
