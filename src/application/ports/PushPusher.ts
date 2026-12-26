import { type TeamsPusher, type TeamsPusherKey } from '@/domain/teamsPusher'
import {
  type WebPushConfig,
  type WebPushPayload,
  type WebPushSubscription
} from '@/domain/webPush'

export interface PushPusher {
  save(
    subscription: WebPushSubscription,
    config: WebPushConfig,
    content: WebPushPayload
  ): Promise<void>
  remove(
    subscription: WebPushSubscription,
    config: WebPushConfig
  ): Promise<void>
  hasTeamsPusher(key: TeamsPusherKey): Promise<boolean>
  saveTeamsPusher(pusher: TeamsPusher, lang: string): Promise<void>
}
