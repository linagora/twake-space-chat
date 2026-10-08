import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type MessageSender } from '@/application/ports/MessageSender'
import { type NotificationRules } from '@/application/ports/NotificationRules'
import { type RoomList } from '@/application/ports/RoomList'
import { type Timelines } from '@/application/ports/Timelines'

type AllPorts = ChatRepository &
  Timelines &
  MessageSender &
  NotificationRules &
  AccountPrefs &
  RoomList

export interface ChatPorts<T extends AllPorts> {
  chatRepository: T
  timelines: T
  messageSender: T
  notificationRules: T
  accountPrefs: T
  roomList: T
}

/** One fake serves every port the chat repository is split into. */
export function chatPorts<T extends AllPorts>(repository: T): ChatPorts<T> {
  return {
    chatRepository: repository,
    timelines: repository,
    messageSender: repository,
    notificationRules: repository,
    accountPrefs: repository,
    roomList: repository
  }
}
