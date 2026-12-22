import { type RoomNotificationPrefsContent } from './extensions'

export interface RoomNotificationPrefs {
  desktop: boolean
  mobile: boolean
  followAllThreads: boolean
  badgeEveryMessage: boolean
  suppressRoomMention: boolean
  muteUntil?: number
}

export type StoredRoomNotificationPrefs = Omit<
  RoomNotificationPrefs,
  'mobile' | 'suppressRoomMention'
>

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function roomsOf(content: unknown): Record<string, unknown> {
  const rooms = isPlainObject(content) ? content.rooms : undefined
  return isPlainObject(rooms) ? rooms : {}
}

const isEnd = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0

export function muteEnds(content: unknown): Readonly<Record<string, number>> {
  return Object.fromEntries(
    Object.entries(roomsOf(content)).flatMap(([id, entry]) => {
      const end = isPlainObject(entry) ? entry.mute_until : undefined
      return isEnd(end) ? [[id, end]] : []
    })
  )
}

export function expiredMutes(content: unknown, now: number): string[] {
  return Object.entries(muteEnds(content))
    .filter(([, end]) => end <= now)
    .map(([id]) => id)
}

export function nextEnd(
  ends: Readonly<Record<string, number>>,
  now: number
): number | null {
  const later = Object.values(ends).filter(end => end > now)
  return later.length > 0 ? Math.min(...later) : null
}

export function nextMuteEnd(content: unknown, now: number): number | null {
  return nextEnd(muteEnds(content), now)
}

export function readRoomNotificationPrefs(
  content: unknown,
  roomId: string
): StoredRoomNotificationPrefs {
  const entry = roomsOf(content)[roomId]
  const room = isPlainObject(entry) ? entry : {}
  return {
    followAllThreads: room.follow_all_threads === true,
    badgeEveryMessage: room.badge_every_message === true,
    desktop: room.desktop !== false,
    ...(isEnd(room.mute_until) && { muteUntil: room.mute_until })
  }
}

export function withRoomNotificationPrefs(
  content: unknown,
  roomId: string,
  prefs: StoredRoomNotificationPrefs
): RoomNotificationPrefsContent {
  const rooms = roomsOf(content)
  const others = Object.entries(rooms).filter(([id]) => id !== roomId)
  const current = rooms[roomId]
  const {
    follow_all_threads: _follow,
    badge_every_message: _badge,
    desktop: _desktop,
    mute_until: _muteUntil,
    ...kept
  } = isPlainObject(current) ? current : {}
  const entry = {
    ...kept,
    ...(prefs.followAllThreads && { follow_all_threads: true }),
    ...(prefs.badgeEveryMessage && { badge_every_message: true }),
    ...(!prefs.desktop && { desktop: false }),
    ...(prefs.muteUntil !== undefined && { mute_until: prefs.muteUntil })
  }
  return {
    rooms: Object.fromEntries(
      Object.keys(entry).length > 0 ? [...others, [roomId, entry]] : others
    )
  }
}
