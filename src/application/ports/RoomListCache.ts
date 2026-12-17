import { type TypingPerson } from '@/application/ports/ChatRepository'
import { type NotificationLevel } from '@/domain/notifications'
import {
  type RoomTag,
  type ThreadUnread,
  type UnreadCount
} from '@/domain/readState'
import { type Room } from '@/domain/room'
import { type RoomPreview, type RoomReaction } from '@/domain/roomPreview'

export interface RoomListEntry extends ThreadUnread {
  room: Room
  unread: UnreadCount
  silentCount?: number
  lastActivityAt: number
  lastMessage: RoomPreview | null
  lastReaction?: RoomReaction | null
  typing?: readonly TypingPerson[]
  notificationLevel: NotificationLevel
  tag?: RoomTag | null
  folders?: readonly string[]
}
