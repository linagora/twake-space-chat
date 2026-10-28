/** A room the user left, kept in the account data (D76). */
export interface ArchivedRoom {
  roomId: string
  name: string
  isDirect: boolean
  leftAt: number
  /** Its picture when it was left (mxc); absent from older entries. */
  avatarUrl?: string | null
  /** The user was banned (not only removed): by whom and why, when known. */
  ban?: { by: string | null; reason: string | null }
}

/** The oldest are dropped past this. */
export const MAX_ARCHIVED = 200

/** What the account data holds, whatever a client wrote there. */
export function readArchive(content: unknown): ArchivedRoom[] {
  const list = (content as { rooms?: unknown } | undefined)?.rooms
  if (!Array.isArray(list)) return []
  return list.filter(
    (entry): entry is ArchivedRoom =>
      typeof entry === 'object' &&
      entry !== null &&
      typeof (entry as ArchivedRoom).roomId === 'string' &&
      typeof (entry as ArchivedRoom).name === 'string' &&
      typeof (entry as ArchivedRoom).isDirect === 'boolean' &&
      typeof (entry as ArchivedRoom).leftAt === 'number'
  )
}

/** Adds a room (once; the newest come first) or, with `null`, drops it. */
export function withArchived(
  rooms: readonly ArchivedRoom[],
  roomId: string,
  room: Omit<ArchivedRoom, 'roomId'> | null
): ArchivedRoom[] {
  const others = rooms.filter(entry => entry.roomId !== roomId)
  return (room ? [{ roomId, ...room }, ...others] : others).slice(
    0,
    MAX_ARCHIVED
  )
}
