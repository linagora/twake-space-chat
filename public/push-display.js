/* Twake Chat: what a closed-tab notification shows, and whether a window of
 * the app tells it already (D22, D62, D70), apart from push-sw.js so that a
 * spec can load it. The pusher is `full`: Sygnal passes the sender, the room
 * name and the content of the event. `in_room`, `body`, `encrypted_body`
 * and `show_text` come from the default_payload, in the language and the
 * choice of the account.
 */
/** The ring of a call (MSC4075), as matrix-js-sdk sends it (D106). */
const RING_TYPE = 'org.matrix.msc4075.rtc.notification'
/** A ring lasts its lifetime, never more than this. */
const MAX_RING_MS = 90000

function pushDisplay(n, now = Date.now()) {
  const sender = n.sender_display_name || n.sender
  // A direct room has no name of its own: the sender is enough
  const room = n.room_name || n.room_alias
  const title = sender
    ? room && room !== sender
      ? `${sender} ${n.in_room || 'in'} ${room}`
      : sender
    : n.title || 'Twake Chat'
  // A call rings while its ring lasts: a late push tells nothing
  if (n.type === RING_TYPE) {
    const ring = n.content || {}
    if (ring.notification_type !== 'ring') return null
    const sentAt = typeof ring.sender_ts === 'number' ? ring.sender_ts : now
    const lifetime =
      typeof ring.lifetime === 'number' ? ring.lifetime : MAX_RING_MS
    const until = sentAt + Math.min(lifetime, MAX_RING_MS)
    if (until <= now) return null
    return { title, body: n.call_body || 'is calling you', until }
  }
  // An encrypted event carries ciphertext only: this worker has no keys (D16)
  if (n.type === 'm.room.encrypted') {
    return { title, body: n.encrypted_body || 'You have an encrypted message' }
  }
  // The text of a message in the clear, when the user shows it
  const content = n.content || {}
  const text =
    n.show_text === true && typeof content.body === 'string' ? content.body : ''
  return { title, body: text || n.body || 'New message' }
}

/** The room a frame of Twake Space shows (`/embed/rooms/:roomId`), or null. */
function embeddedRoomId(url) {
  const match = /^\/embed\/rooms\/([^/?#]+)/.exec(new URL(url).pathname)
  return match ? decodeURIComponent(match[1]) : null
}

const isEmbedded = url => new URL(url).pathname.startsWith('/embed/')

/**
 * A window of the app tells this push itself: a visible tab notifies (or
 * shows the room). A hidden tab may be frozen by the browser, and a frame of
 * Twake Space never notifies (D39): they leave it to the worker, unless the
 * frame is focused on that very room.
 */
function isToldByWindow(windows, roomId, isCall = false) {
  return windows.some(window =>
    isEmbedded(window.url)
      ? // A call rings in any frame of a visible Twake Space (D110)
        (isCall && window.visibilityState === 'visible') ||
        (window.focused && embeddedRoomId(window.url) === roomId)
      : window.visibilityState === 'visible'
  )
}

/** The tab a click opens the room in: focused, else visible, else any. */
function windowToOpen(windows) {
  const tabs = windows.filter(window => !isEmbedded(window.url))
  return (
    tabs.find(window => window.focused) ||
    tabs.find(window => window.visibilityState === 'visible') ||
    tabs[0] ||
    null
  )
}

globalThis.RING_TYPE = RING_TYPE
globalThis.pushDisplay = pushDisplay
globalThis.isToldByWindow = isToldByWindow
globalThis.windowToOpen = windowToOpen
