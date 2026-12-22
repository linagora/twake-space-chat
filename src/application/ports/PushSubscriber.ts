import { type WebPushSubscription } from '@/domain/webPush'

export interface PushSubscriber {
  fetch(): Promise<WebPushSubscription | null>
  subscribe(vapidPublicKey: string): Promise<WebPushSubscription>
  unsubscribe(): Promise<void>
}
