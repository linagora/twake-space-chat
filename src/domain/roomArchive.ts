export interface ArchivedRoom {
  roomId: string
  name: string
  isDirect: boolean
  leftAt: number
  avatarUrl?: string | null
  ban?: { by: string | null; reason: string | null }
}

export const MAX_ARCHIVED = 200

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
