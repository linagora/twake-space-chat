import { type RoomNotificationPrefsContent } from './extensions'

/**
 * « Advanced settings » of a room. Desktop and Mobile are on unless the user
 * turned them off; the two others are off unless the user turned them on.
 */
export interface RoomNotificationPrefs {
  /** The tabs of the app notify the room (and play its sound). */
  desktop: boolean
  /** The server pushes the room (a push rule, not this account data). */
  mobile: boolean
  /** Every thread of the room counts as followed, unless unfollowed (D60). */
  followAllThreads: boolean
  /** A « mentions only » or « nothing » room counts its messages. */
  badgeEveryMessage: boolean
}

/**
 * The part kept in `app.twake.chat.room_notification_prefs`: the phone is
 * told by a push rule of the server, so `mobile` is never stored there.
 */
export type StoredRoomNotificationPrefs = Omit<RoomNotificationPrefs, 'mobile'>

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The map by room of the account data, empty when out of format. */
function roomsOf(content: unknown): Record<string, unknown> {
  const rooms = isPlainObject(content) ? content.rooms : undefined
  return isPlainObject(rooms) ? rooms : {}
}

/**
 * The settings of one room in `app.twake.chat.room_notification_prefs`.
 * Another client may have written anything there: a switch moves from its
 * default only on the exact value (`true`, or `false` for Desktop).
 */
export function readRoomNotificationPrefs(
  content: unknown,
  roomId: string
): StoredRoomNotificationPrefs {
  const entry = roomsOf(content)[roomId]
  const room = isPlainObject(entry) ? entry : {}
  return {
    followAllThreads: room.follow_all_threads === true,
    badgeEveryMessage: room.badge_every_message === true,
    desktop: room.desktop !== false
  }
}

/**
 * The account data with the settings of one room: only the switches away
 * from their default are written, and a room left with no key leaves the
 * map. The other rooms, and the keys this version does not know, are kept.
 */
export function withRoomNotificationPrefs(
  content: unknown,
  roomId: string,
  prefs: StoredRoomNotificationPrefs
): RoomNotificationPrefsContent {
  const rooms = roomsOf(content)
  const others = Object.entries(rooms).filter(([id]) => id !== roomId)
  const current = rooms[roomId]
  // The keys of a later version (or another client) stay as they are
  const {
    follow_all_threads: _follow,
    badge_every_message: _badge,
    desktop: _desktop,
    ...kept
  } = isPlainObject(current) ? current : {}
  const entry = {
    ...kept,
    ...(prefs.followAllThreads && { follow_all_threads: true }),
    ...(prefs.badgeEveryMessage && { badge_every_message: true }),
    ...(!prefs.desktop && { desktop: false })
  }
  return {
    rooms: Object.fromEntries(
      Object.keys(entry).length > 0 ? [...others, [roomId, entry]] : others
    )
  }
}
