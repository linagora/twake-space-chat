import { type Message } from './message'

/**
 * The chats the user deleted for themselves (D186): the room stays, the
 * other members keep it, but its history up to `before_ts` is hidden and the
 * room leaves the list until a newer message arrives.
 */
export type DeletedChats = Readonly<
  Partial<Record<string, { before_ts: number }>>
>

/** What the account data holds, whatever a client wrote there. */
export function readDeletedChats(content: unknown): DeletedChats {
  if (typeof content !== 'object' || content === null) return {}
  return Object.fromEntries(
    Object.entries(content).filter(
      ([, entry]) =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as { before_ts?: unknown }).before_ts === 'number'
    )
  )
}

/** Deleted, and nothing newer since: the room stays out of the list. */
export function isChatHidden(
  deleted: DeletedChats,
  roomId: string,
  lastActivityAt: number
): boolean {
  const entry = deleted[roomId]
  return entry !== undefined && lastActivityAt <= entry.before_ts
}

/** The messages the user did not delete. */
export function withoutDeleted(
  deleted: DeletedChats,
  roomId: string,
  messages: readonly Message[]
): readonly Message[] {
  const entry = deleted[roomId]
  return entry
    ? messages.filter(message => message.sentAt > entry.before_ts)
    : messages
}

/** Something that happened at `at` in the room, newer than its deletion. */
export function isAfterDeletion(
  deleted: DeletedChats,
  roomId: string,
  at: number
): boolean {
  const entry = deleted[roomId]
  return entry === undefined || at > entry.before_ts
}
