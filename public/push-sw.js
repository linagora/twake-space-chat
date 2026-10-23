/* Twake Chat: service worker of the notifications with the tab closed (D22).
 * The pusher is `full`: a push carries the sender, the room name and the
 * content of the event (push-display.js). This worker has no token and no
 * keys (the session lives in the tab), so an encrypted message shows who
 * wrote, never what. The tabs show their own notifications through this
 * registration too, so that both share one tag per message (D70).
 */
self.importScripts('/push-display.js')

/** Sent to a tab: open this room. Read by BrowserNotifier. */
const OPEN_ROOM = 'twake-chat.open-room'

// A new version replaces the old one at once, not when every tab is closed
self.addEventListener('install', () => {
  self.skipWaiting()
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
        // The account it is for, when the pusher named it (D368)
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
        // `account` puts that account on screen as the page starts (D368)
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
