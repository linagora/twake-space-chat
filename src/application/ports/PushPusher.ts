import {
  type WebPushConfig,
  type WebPushPayload,
  type WebPushSubscription
} from '@/domain/webPush'

/** The pusher of this device at the homeserver, which calls the gateway. */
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
}
