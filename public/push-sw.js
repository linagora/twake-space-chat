self.importScripts('/push-display.js', '/media-auth.js', '/call-watch.js')

const OPEN_ROOM = 'twake-chat.open-room'
const ANSWER_ACTION = 'answer'
const DECLINE_ACTION = 'decline'
const CLOSE_CALL = 'twake-chat.close-call'
const ANSWER_CACHE = 'twake-chat.answer-call'
const ANSWER_ENTRY = '/answer-call'
const ANSWER_VALID_MS = 120000

const rememberAnswer = (roomId, userId) =>
  caches
    .open(ANSWER_CACHE)
    .then(cache =>
      cache.put(
        ANSWER_ENTRY,
        new Response(
          JSON.stringify({
            roomId,
            userId: userId || undefined,
            until: Date.now() + ANSWER_VALID_MS
          })
        )
      )
    )
    .catch(() => undefined)
const WATCH_EVERY_MS = 5000

self.addEventListener('install', event => {
  self.skipWaiting()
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

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim())
})

const listWindows = () =>
  self.clients.matchAll({ type: 'window', includeUncontrolled: true })

const readSession = userId =>
  userId ? self.readSealedSession(self.readVault, userId) : null

const watching = new Set()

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
  const notification = data.notification || data
  const eventId = notification.event_id
  const roomId = notification.room_id || ''
  if (!eventId) return

  const isCall = self.isRingPush(notification)
  const tag = isCall ? `call:${roomId}` : eventId

  event.waitUntil(
    Promise.all([
      listWindows(),
      self.registration.getNotifications({ tag })
    ]).then(([windows, shown]) => {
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
          tag,
          silent: false,
          renotify: isCall,
          ...(isCall
            ? {
                requireInteraction: true,
                actions: [
                  { action: ANSWER_ACTION, title: display.answer },
                  { action: DECLINE_ACTION, title: display.decline }
                ]
              }
            : {}),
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

const openRoom = async (roomId, userId, isAnswer) => {
  const target = self.windowToOpen(await listWindows())
  if (!target) {
    const query = userId
      ? `?${new URLSearchParams({ account: userId }).toString()}`
      : ''
    if (isAnswer && roomId) await rememberAnswer(roomId, userId)
    return self.clients.openWindow(
      roomId ? `/rooms/${encodeURIComponent(roomId)}${query}` : '/'
    )
  }
  if (roomId) {
    target.postMessage({ type: OPEN_ROOM, roomId, userId, isAnswer })
  }
  return target.focus()
}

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
      ? declineCall(data).then(isSent =>
          isSent ? undefined : openRoom(roomId, userId, false)
        )
      : openRoom(roomId, userId, event.action === ANSWER_ACTION)
  )
})

const mediaTokens = new Map()
const mediaAccounts = new Map()
const TOKEN_WAIT_MS = 1500

self.addEventListener('message', event => {
  self.applyMediaTokenMessage(mediaTokens, event.data, mediaAccounts)
})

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
  const known = self.thumbnailStoreName(mediaAccounts.get(origin))
  if (key && known) {
    const hit = await (await caches.open(known)).match(key)
    if (hit) return hit
  }
  const response = await answerWithToken(request, origin).catch(() =>
    Response.error()
  )
  const store = self.thumbnailStoreName(mediaAccounts.get(origin))
  if (key && store) {
    keepThumbnail(store, key, response.clone()).catch(() => undefined)
  }
  return response
}

const answerWithToken = async (request, origin) => {
  const token = mediaTokens.get(origin) || (await askTabs(origin))
  if (!token) return fetch(request)
  const response = await fetchWithToken(request, token)
  if (response.status !== 401) return response
  mediaTokens.delete(origin)
  mediaAccounts.delete(origin)
  const fresh = await askTabs(origin)
  return fresh && fresh !== token ? fetchWithToken(request, fresh) : response
}

self.addEventListener('fetch', event => {
  const origin = self.planMediaRequest(event.request.url, event.request.method)
  if (origin) event.respondWith(answerMedia(event.request, origin))
})
