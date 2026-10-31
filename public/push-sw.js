/* Twake Chat: service worker of the notifications with the tab closed (D22).
 * The pusher is `full`: a push carries the sender, the room name and the
 * content of the event (push-display.js). This worker has no token and no
 * keys (the session lives in the tab), so an encrypted message shows who
 * wrote, never what. The tabs show their own notifications through this
 * registration too, so that both share one tag per message (D70).
 */
self.importScripts('/push-display.js', '/media-auth.js')

/** Sent to a tab: open this room. Read by BrowserNotifier. */
const OPEN_ROOM = 'twake-chat.open-room'

// A new version replaces the old one at once, not when every tab is closed
self.addEventListener('install', event => {
  self.skipWaiting()
  // Page navigations go straight to the network, without waking this worker:
  // its fetch handler only answers the media of the homeserver, and a
  // navigation preload would help only a handler that answers pages
  // (static routing API, Chrome 123+; ignored elsewhere)
  if (event.addRoutes) {
    event.waitUntil(
      event
        .addRoutes({
          condition: { requestMode: 'navigate' },
          source: 'network'
        })
        .catch(() => undefined)
    )
  }
})

// The first page load is controlled too, so that its media stream at once
self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim())
})

const listWindows = () =>
  self.clients.matchAll({ type: 'window', includeUncontrolled: true })

self.addEventListener('push', event => {
  let data
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = {}
  }
  // Sygnal flattens the notification and merges default_payload into it
  const notification = data.notification || data
  const eventId = notification.event_id
  const roomId = notification.room_id || ''
  // A count-only update (nothing new to tell)
  if (!eventId) return

  // A call has the tag of its room, as the tab that rings shows it (D106)
  const isCall = notification.type === self.RING_TYPE
  const tag = isCall ? `call:${roomId}` : eventId

  event.waitUntil(
    Promise.all([
      listWindows(),
      self.registration.getNotifications({ tag })
    ]).then(([windows, shown]) => {
      // A visible tab tells it; a tab already showed it, with its text. A
      // call told by the worker is over with its ring; one told by a tab,
      // with the last tab, which would have closed it
      const hasTab = self.windowToOpen(windows) !== null
      const isShown = shown.some(previous =>
        isCall
          ? previous.data && previous.data.until
            ? previous.data.until > Date.now()
            : hasTab
          : true
      )
      if (self.isToldByWindow(windows) || isShown) return undefined
      const display = self.pushDisplay(notification)
      if (!display) return undefined
      return self.registration.showNotification(display.title, {
        body: display.body,
        // The same event, retried, sent twice or shown by a tab: shown once
        tag,
        // Never silent: the OS plays its notification sound, as a worker
        // cannot play a file (D240)
        silent: false,
        renotify: isCall,
        // The account it is for, when the pusher named it (D373)
        data: { roomId, userId: notification.user_id, until: display.until }
      })
    })
  )
})

// The endpoint of the subscription changed. This worker cannot update
// the pusher (no token), so it does nothing: the next start of the app
// subscribes again and sets the pusher.

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const data = event.notification.data || {}
  const roomId = data.roomId || ''
  const userId = data.userId || ''
  event.waitUntil(
    listWindows().then(windows => {
      const target = self.windowToOpen(windows)
      if (!target) {
        // `account` puts that account on screen as the page starts (D373)
        const account = userId ? `?account=${encodeURIComponent(userId)}` : ''
        return self.clients.openWindow(
          roomId ? `/rooms/${encodeURIComponent(roomId)}${account}` : '/'
        )
      }
      // The tab opens the room itself: no reload, the session stays
      if (roomId) target.postMessage({ type: OPEN_ROOM, roomId, userId })
      return target.focus()
    })
  )
})

// The media of the homeserver (D525+): a <video src> points at the media URL
// and the browser streams it; the worker adds the token to that request
// (media-auth.js). Tokens stay in memory, for the origin that gave them.
const mediaTokens = new Map()
// The account each token is of, by origin (its thumbnails have their own store)
const mediaAccounts = new Map()
const TOKEN_WAIT_MS = 1500

self.addEventListener('message', event => {
  self.applyMediaTokenMessage(mediaTokens, event.data, mediaAccounts)
})

// Asks the tabs for the token of an origin: they answer only for their own
// homeserver. Null when none answers in time.
const askTabs = origin =>
  self.clients.matchAll({ type: 'window' }).then(
    windows =>
      new Promise(resolve => {
        let waiting = windows.length
        if (waiting === 0) return resolve(null)
        const timer = setTimeout(() => resolve(null), TOKEN_WAIT_MS)
        for (const tab of windows) {
          const channel = new MessageChannel()
          channel.port1.onmessage = answer => {
            const token = answer.data && answer.data.token
            if (typeof token === 'string' && token !== '') {
              clearTimeout(timer)
              mediaTokens.set(origin, token)
              mediaAccounts.set(origin, answer.data.userId)
              resolve(token)
            } else if (--waiting === 0) {
              clearTimeout(timer)
              resolve(null)
            }
          }
          tab.postMessage({ type: self.MEDIA_TOKEN_REQUEST, origin }, [
            channel.port2
          ])
        }
      })
  )

// Only the token and the range cross: no cookie, no other header of the
// page. A redirect to another origin loses the Authorization header (Fetch
// removes it).
const fetchWithToken = (request, token) => {
  const headers = new Headers({ Authorization: `Bearer ${token}` })
  const range = request.headers.get('range')
  if (range) headers.set('Range', range)
  return fetch(request.url, {
    headers,
    mode: 'cors',
    credentials: 'omit',
    redirect: 'follow'
  })
}

// Thumbnails are immutable by MXC id: cache first, bounded (media-auth.js).
// The Cache API holds the answer under the URL, never the token. Oldest out.
const keepThumbnail = async (store, key, response) => {
  const length = Number(response.headers.get('content-length'))
  if (!self.isCacheableThumbnail(response.status, length)) return
  const cache = await caches.open(store)
  await cache.put(key, response)
  const keys = await cache.keys()
  for (const old of keys.slice(0, keys.length - self.THUMBNAIL_MAX_ENTRIES)) {
    await cache.delete(old)
  }
}

const answerMedia = async (request, origin) => {
  const key = self.thumbnailCacheKey(request.url, request.method)
  // The store of the account whose token goes with this origin; none when
  // the worker restarted and has not asked the tabs yet: no read, no write
  const known = self.thumbnailStoreName(mediaAccounts.get(origin))
  if (key && known) {
    const hit = await (await caches.open(known)).match(key)
    if (hit) return hit
  }
  const response = await answerWithToken(request, origin)
  const store = self.thumbnailStoreName(mediaAccounts.get(origin))
  if (key && store) {
    // Not awaited: the page gets its answer first; a failed put is no error
    keepThumbnail(store, key, response.clone()).catch(() => undefined)
  }
  return response
}

const answerWithToken = async (request, origin) => {
  const token = mediaTokens.get(origin) || (await askTabs(origin))
  // No token: the request goes out as the page made it (a 401 falls back)
  if (!token) return fetch(request)
  const response = await fetchWithToken(request, token)
  if (response.status !== 401) return response
  // Renewed or revoked: once more with what the tabs hold now
  mediaTokens.delete(origin)
  mediaAccounts.delete(origin)
  const fresh = await askTabs(origin)
  return fresh && fresh !== token ? fetchWithToken(request, fresh) : response
}

self.addEventListener('fetch', event => {
  const origin = self.planMediaRequest(event.request.url, event.request.method)
  if (origin) event.respondWith(answerMedia(event.request, origin))
})
