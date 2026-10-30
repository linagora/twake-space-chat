import { type ChatApp } from '@/app/createChatApp'

// Messages of public/media-auth.js, which push-sw.js applies
const MEDIA_TOKEN = 'twake-chat.media-token'
const MEDIA_TOKEN_REQUEST = 'twake-chat.media-token-request'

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
  let origin: string | null = null
  const hand = async (): Promise<string | null> => {
    const auth = await fetchMediaAuth()
    if (!auth) return null
    origin = new URL(auth.homeserverUrl).origin
    container.controller?.postMessage({
      type: MEDIA_TOKEN,
      origin,
      token: auth.accessToken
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
        port?.postMessage({
          token:
            auth &&
            new URL(auth.homeserverUrl).origin ===
              (data as { origin?: unknown }).origin
              ? auth.accessToken
              : null
        })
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
