import { isRecord } from './json'

export interface LastRoom {
  id: string
  name: string
  depth?: number
  badge?: 'space' | 'channel' | 'public' | 'broadcast' | 'voice' | 'forum'
  avatarUrl?: string
  roomCount?: number
  isHash?: boolean
  isAssistant?: boolean
  isPeerGone?: boolean
  isEncrypted?: boolean
  hasAssistant?: boolean
  isPinned?: boolean
  mutedLabel?: string
  isBare?: boolean
}

export interface LastRoomSection {
  title?: string
  isOpen?: boolean
  hasMore?: boolean
  rooms: readonly LastRoom[]
}

/** What the room list showed: never a count, nor a word of a message. */
export interface LastRooms {
  view: string
  isFramed: boolean
  sections: readonly LastRoomSection[]
}

export const LAST_ROOMS_MAX = 40

export function capLastRooms(last: LastRooms, max: number): LastRooms {
  let left = max
  const sections: LastRoomSection[] = []
  for (const section of last.sections) {
    if (left <= 0) break
    const rooms = section.rooms.slice(0, left)
    left -= rooms.length
    sections.push({ ...section, rooms })
  }
  return { ...last, sections }
}

const isRoom = (value: unknown): value is LastRoom =>
  isRecord(value) &&
  typeof value.id === 'string' &&
  typeof value.name === 'string'

const isSection = (value: unknown): value is LastRoomSection =>
  isRecord(value) && Array.isArray(value.rooms) && value.rooms.every(isRoom)

export function isLastRooms(value: unknown): value is LastRooms {
  return (
    isRecord(value) &&
    typeof value.view === 'string' &&
    Array.isArray(value.sections) &&
    value.sections.every(isSection)
  )
}
