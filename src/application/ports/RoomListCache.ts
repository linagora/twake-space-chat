import { type NotificationLevel } from '@/domain/notifications'
import { type RoomTag, type UnreadCount } from '@/domain/readState'
import { type Room } from '@/domain/room'
import { type RoomPreview } from '@/domain/roomPreview'

export interface RoomListEntry {
  room: Room
  unread: UnreadCount
  lastActivityAt: number
  /** The line under the name of the room; null when none is held. */
  lastMessage: RoomPreview | null
  /** Muted (`mentions`, `none`): the list shows it beside the name. */
  notificationLevel: NotificationLevel
  /** Favourite or low priority; absent in a list kept by an older version. */
  tag?: RoomTag | null
}
/**
 * The last room list shown, kept across reloads: sliding sync keeps nothing
 * on the device, so without it a reload shows an empty list until the server
 * answers.
 */
export interface RoomListCache {
  /** Null when nothing was kept for this account. */
  read(): readonly RoomListEntry[] | null
  write(entries: readonly RoomListEntry[]): void
}
