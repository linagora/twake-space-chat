import { type RoomNotificationPrefsContent } from './extensions'

/** « Advanced settings » of a room: both off unless the user set them. */
export interface RoomNotificationPrefs {
  /** Every thread of the room counts as followed, unless unfollowed (D60). */
  followAllThreads: boolean
  /** A « mentions only » or « nothing » room counts its messages. */
  badgeEveryMessage: boolean
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The map by room of the account data, empty when out of format. */
function roomsOf(content: unknown): Record<string, unknown> {
  const rooms = isPlainObject(content) ? content.rooms : undefined
  return isPlainObject(rooms) ? rooms : {}
}

/**
 * The settings of one room in `app.twake.chat.room_notification_prefs`.
 * Another client may have written anything there: a switch is on only when
 * it is exactly `true`.
 */
export function readRoomNotificationPrefs(
  content: unknown,
  roomId: string
): RoomNotificationPrefs {
  const entry = roomsOf(content)[roomId]
  const room = isPlainObject(entry) ? entry : {}
  return {
    followAllThreads: room.follow_all_threads === true,
    badgeEveryMessage: room.badge_every_message === true
  }
}

/**
 * The account data with the settings of one room: only the switches that
 * are on are written, and a room with both off leaves the map. The other
 * rooms are kept as they are.
 */
export function withRoomNotificationPrefs(
  content: unknown,
  roomId: string,
  prefs: RoomNotificationPrefs
): RoomNotificationPrefsContent {
  const rooms = roomsOf(content)
  const others = Object.entries(rooms).filter(([id]) => id !== roomId)
  const current = rooms[roomId]
  // The keys of a later version (or another client) stay as they are
  const {
    follow_all_threads: _follow,
    badge_every_message: _badge,
    ...kept
  } = isPlainObject(current) ? current : {}
  const entry = {
    ...kept,
    ...(prefs.followAllThreads && { follow_all_threads: true }),
    ...(prefs.badgeEveryMessage && { badge_every_message: true })
  }
  return {
    rooms: Object.fromEntries(
      Object.keys(entry).length > 0 ? [...others, [roomId, entry]] : others
    )
  }
}
