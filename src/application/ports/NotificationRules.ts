import {
  type NotificationLevel,
  type NotificationSettings
} from '@/domain/notifications'
import { type Result } from '@/domain/result'

import { type RoomRequestError } from './ChatRepository'

export interface NotificationRules {
  saveNotificationLevel(
    roomId: string,
    level: NotificationLevel
  ): Promise<Result<RoomRequestError>>
  saveSuppressRoomMention(
    roomId: string,
    isOn: boolean
  ): Promise<Result<RoomRequestError>>
  fetchNotificationSettings(): Promise<NotificationSettings>
  saveNotificationSettings(
    settings: NotificationSettings
  ): Promise<Result<RoomRequestError>>
  saveCallRingRule(): Promise<void>
  saveAssistantRequestRule(): Promise<void>
  fetchDoNotDisturb(): Promise<boolean>
  saveDoNotDisturb(isOn: boolean): Promise<Result<RoomRequestError>>
  subscribeDoNotDisturb(listener: (isOn: boolean) => void): () => void
}
