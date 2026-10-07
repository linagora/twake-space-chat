/* Twake Chat: what a closed-tab notification shows (D22), apart from push-sw.js
 * so that a spec can load it. The pusher is `full`: Sygnal passes the sender
 * and the room name. The message text is never shown (the worker has no keys
 * and no token), and an encrypted event has no body at all.
 * `in_room` and `body` come from the default_payload, in the language of the
 * account.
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
  const body =
    n.type === 'm.room.encrypted' ? undefined : n.body || 'New message'
  return { title, body }
}
globalThis.pushDisplay = pushDisplay
