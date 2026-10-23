import { type TypingPerson } from '@/application/ports/ChatRepository'
import { type NotificationLevel } from '@/domain/notifications'
import { type RoomTag, type UnreadCount } from '@/domain/readState'
import { type Room } from '@/domain/room'
import { type RoomPreview, type RoomReaction } from '@/domain/roomPreview'

export interface RoomListEntry {
  room: Room
  unread: UnreadCount
  /** Messages of a « mentions only » room: its row shows them, no total does. */
  silentCount?: number
  lastActivityAt: number
  /** The line under the name of the room; null when none is held. */
  lastMessage: RoomPreview | null
  /** A reaction to a message of the user, newer than `lastMessage`. */
  lastReaction?: RoomReaction | null
  /** The others typing in the room now; never kept across reloads. */
  typing?: readonly TypingPerson[]
  /** Muted (`mentions`, `none`): the list shows it beside the name. */
  notificationLevel: NotificationLevel
  /** Favourite or low priority; absent in a list kept by an older version. */
  tag?: RoomTag | null
  /** The folders of the user holding the room (D237). */
  folders?: readonly string[]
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
