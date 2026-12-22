import { type ChatApp } from '@/app/createChatApp'
import { STORAGE_KEYS } from '@/domain/extensions'

const MEDIA_TOKEN = STORAGE_KEYS.mediaToken
const MEDIA_TOKEN_REQUEST = STORAGE_KEYS.mediaTokenRequest

const WORKER_URL = '/push-sw.js'

const serviceWorker = (): ServiceWorkerContainer | null =>
  typeof navigator !== 'undefined' && 'serviceWorker' in navigator
    ? navigator.serviceWorker
    : null

export function canStreamMedia(): boolean {
  return Boolean(serviceWorker()?.controller)
}

const failedUrls = new Set<string>()
const failedListeners = new Set<() => void>()
let failedVersion = 0

export const isStreamFailed = (url: string): boolean => failedUrls.has(url)
export const subscribeStreamFailures = (listener: () => void): (() => void) => {
  failedListeners.add(listener)
  return () => failedListeners.delete(listener)
}
export const streamFailureVersion = (): number => failedVersion

function watchImageErrors(): () => void {
  if (typeof document === 'undefined') return () => undefined
  const onError = (event: Event): void => {
    const target = event.target
    if (
      !(target instanceof HTMLImageElement) ||
      !target.src.includes('/_matrix/client/v1/media/')
    ) {
      return
    }
    failedUrls.add(target.src)
    failedVersion++
    failedListeners.forEach(listener => {
      listener()
    })
  }
  document.addEventListener('error', onError, true)
  return () => {
    document.removeEventListener('error', onError, true)
  }
}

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
