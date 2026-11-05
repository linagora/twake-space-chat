// The matrix.to links: a person, a room or a message; and the links of
// Twake Chat to a message (D157).
const BASE = 'https://matrix.to/#/'
const APP_ROOM = /^\/rooms\/([^/?#]+)$/

/** A link Twake Chat, served at `origin`, opens at the message. */
export function messageLink(
  origin: string,
  roomId: string,
  eventId: string
): string {
  return `${origin}/rooms/${encodeURIComponent(roomId)}?event=${encodeURIComponent(eventId)}`
}

/** A link Twake Chat, served at `origin`, opens at the room. */
export function roomLink(origin: string, roomId: string): string {
  return `${origin}/rooms/${encodeURIComponent(roomId)}`
}

/** A link any Matrix client opens at a person. */
export function userPermalink(userId: string): string {
  return `${BASE}${encodeURIComponent(userId)}`
}

/** A link any Matrix client opens at the room: its alias or its id. */
export function roomPermalink(aliasOrId: string): string {
  return `${BASE}${encodeURIComponent(aliasOrId)}`
}

export type ParsedPermalink =
  | { kind: 'user'; userId: string }
  | {
      kind: 'room'
      roomId: string
      eventId: string | null
      /** The servers to join through, named by the link (`?via=`). */
      via: readonly string[]
    }

const USER_LINK = /^https:\/\/matrix\.to\/#\/((?:@|%40)[^/?]+)/
// An alias (#room:server) is resolved by whoever knows the rooms
const ROOM_LINK =
  /^https:\/\/matrix\.to\/#\/((?:!|%21|#|%23)[^/?]+)(?:\/((?:\$|%24)[^/?]+))?(?:\?(.*))?/

/**
 * What a href points at, ids decoded; null when it is not a link to one.
 * The links of Twake Chat served at `appOrigin` count too.
 */
export function parsePermalink(
  href: string,
  appOrigin: string
): ParsedPermalink | null {
  if (href.startsWith(`${appOrigin}/`)) {
    const url = new URL(href)
    const roomId = APP_ROOM.exec(url.pathname)?.[1]
    if (roomId) {
      return {
        kind: 'room',
        roomId: decodeURIComponent(roomId),
        eventId: url.searchParams.get('event'),
        via: url.searchParams.getAll('via')
      }
    }
  }
  const userId = USER_LINK.exec(href)?.[1]
  if (userId) return { kind: 'user', userId: decodeURIComponent(userId) }
  const [, roomId, eventId, query] = ROOM_LINK.exec(href) ?? []
  if (!roomId) return null
  return {
    kind: 'room',
    roomId: decodeURIComponent(roomId),
    eventId: eventId ? decodeURIComponent(eventId) : null,
    via: new URLSearchParams(query).getAll('via')
  }
}
