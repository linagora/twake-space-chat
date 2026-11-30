import { type Notifier } from '@/application/ports/Notifier'
import { type PushPusher } from '@/application/ports/PushPusher'
import { type PushSubscriber } from '@/application/ports/PushSubscriber'
import { type WebPushConfig, type WebPushContent } from '@/domain/webPush'

/**
 * Keeps the push subscription in line with this device: subscribed, with a
 * pusher at the homeserver, when browser notifications are on and allowed;
 * removed otherwise. True when the tab may be closed and still notify. Never
 * throws: a failure only means no push.
 */
export type SyncWebPush = (content: WebPushContent) => Promise<boolean>

export function makeSyncWebPush(deps: {
  config: WebPushConfig
  notifier: Notifier
  subscriber: PushSubscriber
  pusher: PushPusher
  /** Whether a ring shows: false without calls (D855). */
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

  // One at a time, each reading the choice anew: a sync still setting the
  // pusher must not land after the user switched it off
  let queue = Promise.resolve(false)
  return content => (queue = queue.then(() => sync(content)))
}
