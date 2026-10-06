import { RelationType, type MatrixEvent } from 'matrix-js-sdk'

/**
 * A message the user sees: not a reaction, not the edit of another one (the
 * SDK applies it to the message it replaces), not deleted. Counted as unread
 * and shown as the last reply of a thread.
 */
export function isShownMessage(event: MatrixEvent): boolean {
  // An event not decrypted (yet) is still the message of somebody
  const type = event.getType()
  return (
    (type === 'm.room.message' || type === 'm.room.encrypted') &&
    !event.isRedacted() &&
    !event.isRelation(RelationType.Replace)
  )
}
