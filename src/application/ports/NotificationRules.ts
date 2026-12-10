import {
  type NotificationLevel,
  type NotificationSettings
} from '@/domain/notifications'
import { type Result } from '@/domain/result'

import { type RoomRequestError } from './ChatRepository'

/** The push rules of the account: one room, or the defaults of direct and group rooms. */
export interface NotificationRules {
  /** Writes the push rules of the room for this level. */
  saveNotificationLevel(
    roomId: string,
    level: NotificationLevel
  ): Promise<Result<RoomRequestError>>
  /** « Suppress @room » of a room: its override push rule, written or deleted. */
  saveSuppressRoomMention(
    roomId: string,
    isOn: boolean
  ): Promise<Result<RoomRequestError>>
  /** The defaults of the account for direct and group rooms. */
  fetchNotificationSettings(): Promise<NotificationSettings>
  saveNotificationSettings(
    settings: NotificationSettings
  ): Promise<Result<RoomRequestError>>
  /**
   * Makes the homeserver push the ring of a call to the pushers of the
   * user, whoever rings (D106). Kept once written; never throws.
   */
  saveCallRingRule(): Promise<void>
  /**
   * Makes the homeserver push a request to bring an assistant in (a state
   * event no default rule matches) to the pushers of the other members
   * (D132). Kept once written; never throws.
   */
  saveAssistantRequestRule(): Promise<void>
  /**
   * « Do not disturb »: the master push rule of the account,
   * `.m.rule.master` (spec, push rules). Off when the account never had it.
   */
  fetchDoNotDisturb(): Promise<boolean>
  saveDoNotDisturb(isOn: boolean): Promise<Result<RoomRequestError>>
  /** Tells the change made on any device; answers its unsubscribe. */
  subscribeDoNotDisturb(listener: (isOn: boolean) => void): () => void
}
