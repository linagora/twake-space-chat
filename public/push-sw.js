/* Twake Chat: service worker of the notifications with the tab closed (D22).
 * The pusher is `full`: a push carries the sender and the room name, shown as
 * the title (push-display.js). This worker has no token and no keys (the
 * session lives in the tab), so it never shows message text.
 */
self.importScripts('/push-display.js')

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
  // A count-only update (nothing new to tell)
  if (!eventId) return

  event.waitUntil(
    listWindows().then(windows => {
      // An open tab already tells the user itself: no duplicate
      if (windows.length > 0) return undefined
      const { title, body } = self.pushDisplay(notification)
      return self.registration.showNotification(title, {
        body,
        // The same event, retried or sent twice: shown once
        tag: eventId,
        data: { roomId: notification.room_id || '' }
      })
    })
  )
})

// The endpoint of the subscription changed. This worker cannot update
// the pusher (no token), so it does nothing: the next start of the app
// subscribes again and sets the pusher.

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const roomId = (event.notification.data || {}).roomId
  const path = roomId ? `/rooms/${encodeURIComponent(roomId)}` : '/'
  event.waitUntil(
    listWindows().then(windows =>
      windows.length > 0 ? windows[0].focus() : self.clients.openWindow(path)
    )
  )
})
