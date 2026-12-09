import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryNotifier } from '@/adapters/memory/InMemoryNotifier'
import {
  InMemoryPushPusher,
  InMemoryPushSubscriber
} from '@/test/fakes/InMemoryPush'

import { makeSaveNotificationDevice } from './notifications'
import { makeSyncWebPush } from './webPush'

const CONFIG = {
  vapidPublicKey: 'key',
  gatewayUrl: 'https://push.test/notify',
  appId: 'app.test'
}
const CONTENT = {
  lang: 'en',
  body: 'New message',
  inRoom: 'in',
  encryptedBody: 'You have an encrypted message',
  callAnswer: 'Join the call',
  callDecline: 'Decline',
  callBody: 'is calling you',
  assistantBody: 'wants an assistant'
}

const setup = (
  ringsCalls = true
): {
  notifier: InMemoryNotifier
  subscriber: InMemoryPushSubscriber
  pusher: InMemoryPushPusher
  sync: () => Promise<boolean>
} => {
  const notifier = new InMemoryNotifier()
  notifier.permission = 'granted'
  const subscriber = new InMemoryPushSubscriber()
  const pusher = new InMemoryPushPusher()
  const syncWebPush = makeSyncWebPush({
    config: CONFIG,
    notifier,
    subscriber,
    pusher,
    ringsCalls
  })
  return { notifier, subscriber, pusher, sync: () => syncWebPush(CONTENT) }
}

describe('syncWebPush', () => {
  it('subscribes and sets the pusher when browser notifications are on and allowed', async () => {
    const { subscriber, pusher, sync } = setup()

    expect(await sync()).toBe(true)

    expect(subscriber.subscription).not.toBeNull()
    expect([...pusher.pushers.values()]).toEqual([
      {
        appId: 'app.test',
        body: 'New message',
        showText: true,
        ringsCalls: true
      }
    ])
  })

  it('tells the pusher when the user hides the text of messages', async () => {
    const { notifier, pusher, sync } = setup()
    notifier.preferences = { browser: true, sound: false, showText: false }

    await sync()

    expect([...pusher.pushers.values()][0]?.showText).toBe(false)
  })

  it('tells the pusher that no ring shows without calls (D855)', async () => {
    const { pusher, sync } = setup(false)

    await sync()

    expect([...pusher.pushers.values()][0]?.ringsCalls).toBe(false)
  })

  it('ends switched off when the user switches off during a sync', async () => {
    const { notifier, subscriber, pusher, sync } = setup()
    // The homeserver answers late, as it does over the network
    const save = pusher.save.bind(pusher)
    pusher.save = async (...args) => {
      await new Promise(resolve => setTimeout(resolve, 10))
      await save(...args)
    }

    const opening = sync()
    notifier.preferences = { browser: false, sound: false, showText: true }
    const switchedOff = sync()

    await Promise.all([opening, switchedOff])
    expect(subscriber.subscription).toBeNull()
    expect(pusher.pushers.size).toBe(0)
  })

  it('removes both when the user switches them off', async () => {
    const { notifier, subscriber, pusher, sync } = setup()
    await sync()

    notifier.preferences = { browser: false, sound: false, showText: true }

    expect(await sync()).toBe(false)
    expect(subscriber.subscription).toBeNull()
    expect(pusher.pushers.size).toBe(0)
  })

  it('does nothing without the permission', async () => {
    const { notifier, subscriber, sync } = setup()
    notifier.permission = 'denied'

    expect(await sync()).toBe(false)
    expect(subscriber.subscription).toBeNull()
  })

  it('subscribes once the user unblocks the browser after a refusal (the wish was kept)', async () => {
    const { notifier, subscriber, sync } = setup()
    notifier.permission = 'default'
    notifier.answer = 'denied'
    const save = makeSaveNotificationDevice({
      notifier,
      analytics: new InMemoryAnalytics()
    })
    await save({ browser: true, sound: false, showText: true }, 'pointer')
    expect(await sync()).toBe(false)
    expect(subscriber.subscription).toBeNull()

    // The user unblocks the site in the browser, then reloads
    notifier.permission = 'granted'

    expect(await sync()).toBe(true)
    expect(subscriber.subscription).not.toBeNull()
  })

  it('never throws: a browser without push service means no push', async () => {
    const { subscriber, sync } = setup()
    subscriber.isBroken = true

    expect(await sync()).toBe(false)
  })
})
