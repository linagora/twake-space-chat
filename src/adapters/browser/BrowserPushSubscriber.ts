import { type PushSubscriber } from '@/application/ports/PushSubscriber'
import { type WebPushSubscription } from '@/domain/webPush'

/** Served from `public/`, at the root so that its scope is the whole app. */
const WORKER_URL = '/push-sw.js'

/** The bytes of a base64url string, as the push service wants the key. */
function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))
  return Uint8Array.from(binary, character => character.charCodeAt(0))
}

function toBase64Url(buffer: ArrayBuffer | null): string {
  const bytes = new Uint8Array(buffer ?? new ArrayBuffer(0))
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

function describe(subscription: PushSubscription): WebPushSubscription {
  return {
    endpoint: subscription.endpoint,
    p256dh: toBase64Url(subscription.getKey('p256dh')),
    auth: toBase64Url(subscription.getKey('auth'))
  }
}

const isSupported = (): boolean =>
  'serviceWorker' in navigator && 'PushManager' in window

/**
 * The Push API. The service worker `push-sw.js` shows the notification of a
 * push while the tab is closed (D22).
 */
export class BrowserPushSubscriber implements PushSubscriber {
  async fetch(): Promise<WebPushSubscription | null> {
    if (!isSupported()) return null
    const registration = await navigator.serviceWorker.getRegistration('/')
    const subscription = await registration?.pushManager.getSubscription()
    return subscription ? describe(subscription) : null
  }

  async subscribe(vapidPublicKey: string): Promise<WebPushSubscription> {
    if (!isSupported()) throw new Error('push is not supported')
    // The worker and the script it imports change together: never a stale one
    await navigator.serviceWorker.register(WORKER_URL, {
      scope: '/',
      updateViaCache: 'none'
    })
    const registration = await navigator.serviceWorker.ready
    const subscription =
      (await registration.pushManager.getSubscription()) ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: fromBase64Url(vapidPublicKey)
      }))
    return describe(subscription)
  }

  async unsubscribe(): Promise<void> {
    if (!isSupported()) return
    const registration = await navigator.serviceWorker.getRegistration('/')
    const subscription = await registration?.pushManager.getSubscription()
    await subscription?.unsubscribe()
  }
}
