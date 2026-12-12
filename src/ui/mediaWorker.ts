import { type ChatApp } from '@/app/createChatApp'
import { STORAGE_KEYS } from '@/domain/extensions'

// Messages of public/media-auth.js, which push-sw.js applies
const MEDIA_TOKEN = STORAGE_KEYS.mediaToken
const MEDIA_TOKEN_REQUEST = STORAGE_KEYS.mediaTokenRequest

/** The worker of push-sw.js, served at the root so that its scope is the app. */
const WORKER_URL = '/push-sw.js'

const serviceWorker = (): ServiceWorkerContainer | null =>
  typeof navigator !== 'undefined' && 'serviceWorker' in navigator
    ? navigator.serviceWorker
    : null

/** Whether a worker controls this page: only then a media URL gets its token. */
export function canStreamMedia(): boolean {
  return Boolean(serviceWorker()?.controller)
}

// Media URLs an <img> failed to load through the worker: they use the blob
// path instead. A set and a version, read with useSyncExternalStore.
const failedUrls = new Set<string>()
const failedListeners = new Set<() => void>()
let failedVersion = 0

export const isStreamFailed = (url: string): boolean => failedUrls.has(url)
export const subscribeStreamFailures = (listener: () => void): (() => void) => {
  failedListeners.add(listener)
  return () => failedListeners.delete(listener)
}
export const streamFailureVersion = (): number => failedVersion

/** Sends a failed worker image to the existing blob fallback, including in portals. */
export function reportStreamImageFailure(url: string): void {
  if (!url.includes('/_matrix/client/v1/media/') || failedUrls.has(url)) return
  failedUrls.add(url)
  failedVersion++
  failedListeners.forEach(listener => {
    listener()
  })
}

/** Notes an <img> of the homeserver media that failed (capture: errors do not bubble). */
function watchImageErrors(): () => void {
  if (typeof document === 'undefined') return () => undefined
  const onError = (event: Event): void => {
    const target = event.target
    if (target instanceof HTMLImageElement) {
      reportStreamImageFailure(target.src)
    }
  }
  document.addEventListener('error', onError, true)
  return () => {
    document.removeEventListener('error', onError, true)
  }
}

/**
 * Registers the media worker and keeps it supplied with the token of the
 * session: given at the start, asked back when the worker restarted or the
 * token changed (it answers for its own homeserver only), forgotten on
 * cleanup. Every failure (no support, private mode, a frame of another site)
 * leaves the media on the download path. Returns the cleanup.
 */
export function startMediaWorker(
  fetchMediaAuth: ChatApp['attachments']['fetchMediaAuth']
): () => void {
  const container = serviceWorker()
  if (!container) return () => undefined
  const unwatch = watchImageErrors()
  let origin: string | null = null
  const hand = async (): Promise<string | null> => {
    const auth = await fetchMediaAuth()
    if (!auth) return null
    origin = new URL(auth.homeserverUrl).origin
    container.controller?.postMessage({
      type: MEDIA_TOKEN,
      origin,
      token: auth.accessToken,
      userId: auth.userId
    })
    return auth.accessToken
  }
  const onMessage = (event: MessageEvent): void => {
    const data: unknown = event.data
    if (
      typeof data !== 'object' ||
      data === null ||
      (data as { type?: unknown }).type !== MEDIA_TOKEN_REQUEST
    ) {
      return
    }
    const [port] = event.ports
    void fetchMediaAuth()
      .then(auth =>
        port?.postMessage(
          auth &&
            new URL(auth.homeserverUrl).origin ===
              (data as { origin?: unknown }).origin
            ? { token: auth.accessToken, userId: auth.userId }
            : { token: null }
        )
      )
      .catch(() => port?.postMessage({ token: null }))
  }
  container.addEventListener('message', onMessage)
  container
    .register(WORKER_URL, { scope: '/', updateViaCache: 'none' })
    .then(() => hand())
    .catch(() => undefined)
  // The first page load is claimed by the worker once active
  const onControl = (): void => {
    void hand().catch(() => undefined)
  }
  container.addEventListener('controllerchange', onControl)
  return () => {
    unwatch()
    container.removeEventListener('message', onMessage)
    container.removeEventListener('controllerchange', onControl)
    if (origin) {
      container.controller?.postMessage({
        type: MEDIA_TOKEN,
        origin,
        token: null
      })
    }
  }
}
