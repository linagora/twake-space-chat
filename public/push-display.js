/* Twake Chat: what a closed-tab notification shows, and whether a window of
 * the app tells it already (D22, D62, D70), apart from push-sw.js so that a
 * spec can load it. The pusher is `full`: Sygnal passes the sender, the room
 * name and the content of the event. `in_room`, `body`, `encrypted_body`
 * and `show_text` come from the default_payload, in the language and the
 * choice of the account.
 */
function pushDisplay(n) {
  const sender = n.sender_display_name || n.sender
  // A direct room has no name of its own: the sender is enough
  const room = n.room_name || n.room_alias
  const title = sender
    ? room && room !== sender
      ? `${sender} ${n.in_room || 'in'} ${room}`
      : sender
    : n.title || 'Twake Chat'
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
function isToldByWindow(windows, roomId) {
  return windows.some(window =>
    isEmbedded(window.url)
      ? window.focused && embeddedRoomId(window.url) === roomId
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

globalThis.pushDisplay = pushDisplay
globalThis.isToldByWindow = isToldByWindow
globalThis.windowToOpen = windowToOpen
