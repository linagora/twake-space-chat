import { type Notifier } from '@/application/ports/Notifier'
import { type PushPusher } from '@/application/ports/PushPusher'
import { type PushSubscriber } from '@/application/ports/PushSubscriber'
import { type WebPushConfig, type WebPushContent } from '@/domain/webPush'

export type SyncWebPush = (content: WebPushContent) => Promise<boolean>

export function makeSyncWebPush(deps: {
  config: WebPushConfig
  notifier: Notifier
  subscriber: PushSubscriber
  pusher: PushPusher
  ringsCalls: boolean
}): SyncWebPush {
  const { config, notifier, subscriber, pusher, ringsCalls } = deps

  const sync = async (content: WebPushContent): Promise<boolean> => {
    try {
      const preferences = notifier.fetchPreferences()
      const isWanted =
        preferences.browser && notifier.fetchPermission() === 'granted'
      if (isWanted) {
        const subscription = await subscriber.subscribe(config.vapidPublicKey)
        await pusher.save(subscription, config, {
          ...content,
          showText: preferences.showText,
          ringsCalls
        })
        return true
      }
      const existing = await subscriber.fetch()
      if (existing) {
        await pusher.remove(existing, config)
        await subscriber.unsubscribe()
      }
    } catch {
      // No push: the tab still notifies by itself
    }
    return false
  }

  let queue = Promise.resolve(false)
  return content => (queue = queue.then(() => sync(content)))
}
