import {
  type WebPushConfig,
  type WebPushContent,
  type WebPushSubscription
} from '@/domain/webPush'

/** The pusher of this device at the homeserver, which calls the gateway. */
export interface PushPusher {
  save(
    subscription: WebPushSubscription,
    config: WebPushConfig,
    content: WebPushContent
  ): Promise<void>
  remove(
    subscription: WebPushSubscription,
    config: WebPushConfig
  ): Promise<void>
}
