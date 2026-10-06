import { type WebPushSubscription } from '@/domain/webPush'

/** The push subscription of this browser, which the push service delivers to. */
export interface PushSubscriber {
  /** Null when this browser has none. */
  fetch(): Promise<WebPushSubscription | null>
  /** Reuses the subscription of this browser, or creates it. */
  subscribe(vapidPublicKey: string): Promise<WebPushSubscription>
  unsubscribe(): Promise<void>
}
