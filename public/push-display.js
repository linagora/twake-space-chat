const RING_TYPE = 'org.matrix.msc4075.rtc.notification'
const LEGACY_RING_TYPE = 'org.matrix.msc4075.call.notify'
const ASSISTANT_REQUEST_TYPE = 'app.twake.chat.assistant_request'
const MAX_RING_MS = 120000

const quietCall = (n, title) => ({
  title,
  body: n.quiet_call_body || 'started a call'
})

function pushDisplay(n, now = Date.now()) {
  const sender = n.sender_display_name || n.sender
  const room = n.room_name || n.room_alias
  const title = sender
    ? room && room !== sender
      ? `${sender} ${n.in_room || 'in'} ${room}`
      : sender
    : n.title || 'Twake Chat'
  if (n.type === RING_TYPE) {
    const ring = n.content || {}
    if (ring.notification_type === 'notification') return quietCall(n, title)
    if (ring.notification_type !== 'ring') return null
    if (n.rings_calls === false) return null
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
  if (n.type === 'm.room.encrypted') {
    return { title, body: n.encrypted_body || 'You have an encrypted message' }
  }
  const content = n.content || {}
  const text =
    n.show_text === true && typeof content.body === 'string' ? content.body : ''
  return { title, body: text || n.body || 'New message' }
}

const isEmbedded = url => new URL(url).pathname.startsWith('/embed/')

function isToldByWindow(windows) {
  return windows.some(window => window.visibilityState === 'visible')
}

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
