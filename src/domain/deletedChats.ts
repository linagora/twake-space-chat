import { type Message } from './message'

export type DeletedChats = Readonly<
  Partial<Record<string, { before_ts: number }>>
>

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

export function isChatHidden(
  deleted: DeletedChats,
  roomId: string,
  lastActivityAt: number
): boolean {
  const entry = deleted[roomId]
  return entry !== undefined && lastActivityAt <= entry.before_ts
}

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

export function isAfterDeletion(
  deleted: DeletedChats,
  roomId: string,
  at: number
): boolean {
  const entry = deleted[roomId]
  return entry === undefined || at > entry.before_ts
}
