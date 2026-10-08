// The matrix.to links: a person, a room or a message.
const BASE = 'https://matrix.to/#/'

/** A link any Matrix client opens at a person. */
export function userPermalink(userId: string): string {
  return `${BASE}${encodeURIComponent(userId)}`
}

/** A link any Matrix client opens at the room: its alias or its id. */
export function roomPermalink(aliasOrId: string): string {
  return `${BASE}${encodeURIComponent(aliasOrId)}`
}

/** A link any Matrix client opens at the message. */
export function eventPermalink(roomId: string, eventId: string): string {
  return `${BASE}${encodeURIComponent(roomId)}/${encodeURIComponent(eventId)}`
}

export type ParsedPermalink =
  | { kind: 'user'; userId: string }
  | { kind: 'room'; roomId: string; eventId: string | null }

const USER_LINK = /^https:\/\/matrix\.to\/#\/((?:@|%40)[^/?]+)/
// An alias (#room:server) is resolved by whoever knows the rooms
const ROOM_LINK =
  /^https:\/\/matrix\.to\/#\/((?:!|%21|#|%23)[^/?]+)(?:\/((?:\$|%24)[^/?]+))?/

/** What a href points at, ids decoded; null when it is not a link to one. */
export function parsePermalink(href: string): ParsedPermalink | null {
  const userId = USER_LINK.exec(href)?.[1]
  if (userId) return { kind: 'user', userId: decodeURIComponent(userId) }
  const [, roomId, eventId] = ROOM_LINK.exec(href) ?? []
  if (!roomId) return null
  return {
    kind: 'room',
    roomId: decodeURIComponent(roomId),
    eventId: eventId ? decodeURIComponent(eventId) : null
  }
}
