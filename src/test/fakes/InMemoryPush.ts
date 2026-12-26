import { type PushPusher } from '@/application/ports/PushPusher'
import { type PushSubscriber } from '@/application/ports/PushSubscriber'
import { type TeamsPusher, type TeamsPusherKey } from '@/domain/teamsPusher'
import {
  type WebPushConfig,
  type WebPushPayload,
  type WebPushSubscription
} from '@/domain/webPush'

export class InMemoryPushSubscriber implements PushSubscriber {
  subscription: WebPushSubscription | null = null
  isBroken = false

  fetch(): Promise<WebPushSubscription | null> {
    return Promise.resolve(this.subscription)
  }

  subscribe(vapidPublicKey: string): Promise<WebPushSubscription> {
    if (this.isBroken) return Promise.reject(new Error('no push service'))
    this.subscription ??= {
      endpoint: `https://push.test/${vapidPublicKey}`,
      p256dh: 'p256dh',
      auth: 'auth'
    }
    return Promise.resolve(this.subscription)
  }

  unsubscribe(): Promise<void> {
    this.subscription = null
    return Promise.resolve()
  }
}

export class InMemoryPushPusher implements PushPusher {
  readonly pushers = new Map<
    string,
    { appId: string; body: string; showText: boolean; ringsCalls: boolean }
  >()
  readonly teamsPushers = new Map<string, TeamsPusher>()

  save(
    subscription: WebPushSubscription,
    config: WebPushConfig,
    content: WebPushPayload
  ): Promise<void> {
    this.pushers.set(subscription.p256dh, {
      appId: config.appId,
      body: content.body,
      showText: content.showText,
      ringsCalls: content.ringsCalls
    })
    return Promise.resolve()
  }

  remove(subscription: WebPushSubscription): Promise<void> {
    this.pushers.delete(subscription.p256dh)
    return Promise.resolve()
  }

  hasTeamsPusher({ appId, pushkey }: TeamsPusherKey): Promise<boolean> {
    return Promise.resolve(this.teamsPushers.get(pushkey)?.appId === appId)
  }

  saveTeamsPusher(pusher: TeamsPusher): Promise<void> {
    this.teamsPushers.set(pusher.pushkey, pusher)
    return Promise.resolve()
  }
}
