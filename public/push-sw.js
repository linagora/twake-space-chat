/* Twake Chat: service worker of the notifications with the tab closed (D22).
 * The pusher is `full`: a push carries the sender, the room name and the
 * content of the event (push-display.js). This worker has no keys, so an
 * encrypted message shows who wrote, never what. It reads the session of the
 * page while a call rings, for that call alone (call-watch.js, D579). The tabs
 * show their own notifications through this registration too, so that both
 * share one tag per message (D70).
 */
self.importScripts('/push-display.js', '/media-auth.js', '/call-watch.js')

/** Sent to a tab: open this room. Read by BrowserNotifier. */
const OPEN_ROOM = 'twake-chat.open-room'
/** The buttons of a call; an answer is what its click asks the tab or the page. */
const ANSWER_ACTION = 'answer'
const DECLINE_ACTION = 'decline'
/** Sent by a tab that shows a call: close it when its ring ends. */
const CLOSE_CALL = 'twake-chat.close-call'
/**
 * The button of a ring, for the page this worker opens. Not in its address:
 * anyone can send a link, and answering opens the microphone (D578). Read and
 * deleted by BrowserNotifier; at most 120 s, the longest ring (MSC4075).
 */
const ANSWER_CACHE = 'twake-chat.answer-call'
const ANSWER_ENTRY = '/answer-call'
const ANSWER_VALID_MS = 120000

/** Never in the way: without it the page opens and rings, one click from it. */
const rememberAnswer = (roomId, userId) =>
  caches
    .open(ANSWER_CACHE)
    .then(cache =>
      cache.put(
        ANSWER_ENTRY,
        new Response(
          JSON.stringify({
            roomId,
            // None from a tab of before multi-account: any account opens it
            userId: userId || undefined,
            until: Date.now() + ANSWER_VALID_MS
          })
        )
      )
    )
    .catch(() => undefined)
/** How often a call with no visible tab reads the room, and rings again. */
const WATCH_EVERY_MS = 5000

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

const readSession = userId =>
  userId ? self.readSealedSession(self.readVault, userId) : null

// The same call, told by a tab and by a push, or by two tabs: one watch
const watching = new Set()

/**
 * Until the ring ends. A visible tab knows the call from its sync and closes
 * the notification; otherwise this worker reads the room, as nothing is pushed
 * when the caller hangs up (MSC4075). Another ring may have taken the tag: that
 * one has its own watch.
 */
const watchCall = async (tag, until) => {
  const id = `${tag}:${until}`
  if (watching.has(id)) return
  watching.add(id)
  let session = null
  for (;;) {
    await new Promise(resolve => {
      setTimeout(resolve, Math.min(WATCH_EVERY_MS, until - Date.now()))
    })
    const notifications = await self.registration.getNotifications({ tag })
    const shown = notifications.find(item => item.data?.until === until)
    if (!shown) break
    if (Date.now() >= until) {
      shown.close()
      break
    }
    if (self.isToldByWindow(await listWindows())) continue
    const { roomId, userId, eventId } = shown.data
    session = session || (await readSession(userId))
    if (
      session &&
      eventId &&
      (await self.fetchRingIsOver(session, roomId, userId, eventId))
    ) {
      shown.close()
      break
    }
  }
  watching.delete(id)
}

// A tab told a call: its notification may outlive it
self.addEventListener('message', event => {
  if (event.data && event.data.type === CLOSE_CALL) {
    event.waitUntil(watchCall(event.data.tag, event.data.until))
  }
})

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
      const shownNotification = self.registration.showNotification(
        display.title,
        {
          body: display.body,
          // The same event, retried, sent twice or shown by a tab: shown once
          tag,
          // Never silent: a worker cannot play a file, and the system may play
          // its sound (D240; Chrome on macOS asks for none, D579)
          silent: false,
          renotify: isCall,
          // A call stays on screen while it rings, with its button
          ...(isCall
            ? {
                requireInteraction: true,
                actions: [
                  { action: ANSWER_ACTION, title: display.answer },
                  { action: DECLINE_ACTION, title: display.decline }
                ]
              }
            : {}),
          // The account it is for, when the pusher named it (D373)
          data: {
            roomId,
            userId: notification.user_id,
            until: display.until,
            eventId
          }
        }
      )
      return isCall
        ? shownNotification.then(() => watchCall(tag, display.until))
        : shownNotification
    })
  )
})

// The endpoint of the subscription changed. This worker does not update the
// pusher: the next start of the app subscribes again and sets it.

const openRoom = async (roomId, userId, isAnswer) => {
  const target = self.windowToOpen(await listWindows())
  if (!target) {
    // `account` puts that account on screen as the page starts (D373)
    const query = userId
      ? `?${new URLSearchParams({ account: userId }).toString()}`
      : ''
    if (isAnswer && roomId) await rememberAnswer(roomId, userId)
    return self.clients.openWindow(
      roomId ? `/rooms/${encodeURIComponent(roomId)}${query}` : '/'
    )
  }
  // The tab opens the room itself: no reload, the session stays
  if (roomId) {
    target.postMessage({ type: OPEN_ROOM, roomId, userId, isAnswer })
  }
  return target.focus()
}

/** The tabs learn it from their sync, the caller too (MSC4075). */
const declineCall = async ({ roomId, userId, eventId }) => {
  const session = await readSession(userId)
  return Boolean(
    session && eventId && (await self.sendDecline(session, roomId, eventId))
  )
}

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const data = event.notification.data || {}
  const roomId = data.roomId || ''
  const userId = data.userId || ''
  event.waitUntil(
    event.action === DECLINE_ACTION
      ? // Not sent: the room, whose ring declines from the page
        declineCall(data).then(isSent =>
          isSent ? undefined : openRoom(roomId, userId, false)
        )
      : openRoom(roomId, userId, event.action === ANSWER_ACTION)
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
  // A failed network answers an error response, not a rejection of respondWith
  const response = await answerWithToken(request, origin).catch(() =>
    Response.error()
  )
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
