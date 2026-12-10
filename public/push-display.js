/* Twake Chat: what a closed-tab notification shows, and whether a window of
 * the app tells it already (D22, D62, D70), apart from push-sw.js so that a
 * spec can load it. The pusher is `full`: Sygnal passes the sender, the room
 * name and the content of the event. `in_room`, `body`, `encrypted_body`
 * and `show_text` come from the default_payload, in the language and the
 * choice of the account.
 */
/** The ring of a call (MSC4075), as matrix-js-sdk sends it (D106). */
const RING_TYPE = 'org.matrix.msc4075.rtc.notification'
/** The earlier name of the same event (`notify_type`): it never rings either. */
const LEGACY_RING_TYPE = 'org.matrix.msc4075.call.notify'
/** The request to bring an assistant in, a state event (D132). */
const ASSISTANT_REQUEST_TYPE = 'app.twake.chat.assistant_request'
/** A ring lasts its lifetime, never more than 2 min (MSC4075); same cap in MatrixCalls.ts. */
const MAX_RING_MS = 120000

const quietCall = (n, title) => ({
  title,
  body: n.quiet_call_body || 'started a call'
})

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
    // A call started without ringing tells itself as a message does
    if (ring.notification_type === 'notification') return quietCall(n, title)
    if (ring.notification_type !== 'ring') return null
    // A deployment without calls (D855); a pusher saved before says nothing
    if (n.rings_calls === false) return null
    // Written by the caller: a date to come would never close the notification
    const sentAt =
      typeof ring.sender_ts === 'number' ? Math.min(ring.sender_ts, now) : now
    const lifetime =
      typeof ring.lifetime === 'number' ? ring.lifetime : MAX_RING_MS
    const until = sentAt + Math.min(lifetime, MAX_RING_MS)
    if (until <= now) return null
    return {
      title,
      body: n.call_body || 'is calling you',
      until,
      answer: n.call_answer || 'Answer',
      decline: n.call_decline || 'Decline'
    }
  }
  if (
    n.type === LEGACY_RING_TYPE &&
    (n.content || {}).notify_type === 'notify'
  ) {
    return quietCall(n, title)
  }
  if (n.type === ASSISTANT_REQUEST_TYPE) {
    return { title, body: n.assistant_body || 'Wants to bring an assistant in' }
  }
  // An encrypted event carries ciphertext only: this worker has no keys
  if (n.type === 'm.room.encrypted') {
    return { title, body: n.encrypted_body || 'You have an encrypted message' }
  }
  // The text of a message in the clear, when the user shows it
  const content = n.content || {}
  const text =
    n.show_text === true && typeof content.body === 'string' ? content.body : ''
  return { title, body: text || n.body || 'New message' }
}

const isEmbedded = url => new URL(url).pathname.startsWith('/embed/')

/**
 * A window of the app tells this push itself: a visible tab notifies (or
 * shows the room), and a frame of a visible Twake Space asks Space to show
 * it, which opens the space on a click (D114); a call rings there too
 * (D110). A hidden page may be frozen by the browser: it leaves it to the
 * worker.
 */
function isToldByWindow(windows) {
  return windows.some(window => window.visibilityState === 'visible')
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
globalThis.isRingPush = n =>
  n.type === RING_TYPE && (n.content || {}).notification_type !== 'notification'
globalThis.pushDisplay = pushDisplay
globalThis.isToldByWindow = isToldByWindow
globalThis.windowToOpen = windowToOpen
