// The matrix.to links: a person, a room or a message; and the links of
// Twake Chat to a message (D157).
import { type RoomInfo } from './message'
import { safeDecode } from './safeDecode'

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

/**
 * A link Twake Chat, served at `origin`, opens at the room, joined through
 * the servers of `via` (D581).
 */
export function roomLink(
  origin: string,
  roomId: string,
  via: readonly string[] = []
): string {
  const query = new URLSearchParams(via.map(server => ['via', server]))
  const search = via.length > 0 ? `?${query.toString()}` : ''
  return `${origin}/rooms/${encodeURIComponent(roomId)}${search}`
}

/**
 * The link to share a room: by its alias, else by its id with the servers to
 * join through, since a room id names no server from room version 12 (D749).
 */
export function shareLinkOf(
  origin: string,
  info: Pick<RoomInfo, 'roomId' | 'shareAlias' | 'shareVia'>
): string {
  return info.shareAlias
    ? roomLink(origin, info.shareAlias)
    : roomLink(origin, info.roomId, info.shareVia)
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

/** A link of Twake Chat to the room `rawRoomId`, at a message or not. */
function appLink(url: URL, rawRoomId: string): ParsedPermalink | null {
  const roomId = safeDecode(rawRoomId)
  // A broken escape names no room: a plain web link (#1446)
  if (roomId === null) return null
  return {
    kind: 'room',
    roomId,
    eventId: url.searchParams.get('event'),
    via: url.searchParams.getAll('via')
  }
}

/** A matrix.to link to a room or a message; null for anything else. */
function matrixRoomLink(href: string): ParsedPermalink | null {
  const [, rawRoomId, rawEventId, query] = ROOM_LINK.exec(href) ?? []
  const roomId = safeDecode(rawRoomId ?? '')
  const eventId = rawEventId === undefined ? null : safeDecode(rawEventId)
  // A broken escape names no room nor message: a plain web link (#1446)
  if (!roomId || (rawEventId !== undefined && eventId === null)) return null
  return {
    kind: 'room',
    roomId,
    eventId,
    via: new URLSearchParams(query).getAll('via')
  }
}

/**
 * What a href points at, ids decoded; null when it is not a link to one, or
 * when an id does not decode (a plain web link, #1446). The links of Twake
 * Chat served at `appOrigin` count too.
 */
export function parsePermalink(
  href: string,
  appOrigin: string
): ParsedPermalink | null {
  if (href.startsWith(`${appOrigin}/`)) {
    const url = new URL(href)
    const rawRoomId = APP_ROOM.exec(url.pathname)?.[1]
    if (rawRoomId !== undefined) return appLink(url, rawRoomId)
  }
  const rawUserId = USER_LINK.exec(href)?.[1]
  if (rawUserId === undefined) return matrixRoomLink(href)
  const userId = safeDecode(rawUserId)
  return userId === null ? null : { kind: 'user', userId }
}

const ROOM_ADDRESS = /^[#!][^\s:]+:[^\s:/?]+(?::\d+)?$/
// Room version 12 ids have no server: `!opaque`
const OPAQUE_ID = /^![^\s:/?#]+$/

/** The alias or id a text stands for: itself, or the one of a room link. */
function typedRoom(typed: string): ParsedPermalink | null {
  if (!typed.startsWith('https://'))
    return { kind: 'room', roomId: typed, eventId: null, via: [] }
  const link = parsePermalink(typed, '')
  return link?.kind === 'room' && link.eventId === null ? link : null
}

/** A v12 id from a link: joined through the link's servers, at least one not ours. */
function opaqueRoom(
  room: { roomId: string; via: readonly string[] },
  ownServer: string
): { roomId: string; via: readonly string[] } | null {
  const via = [...new Set(room.via)]
  return via.some(server => server !== ownServer)
    ? { roomId: room.roomId, via }
    : null
}

/**
 * A room of another server typed whole: its alias or id, or a matrix.to room
 * link (a room version 12 id has no server: only the link, with a `?via=`).
 * The servers to join through: the one of the address, then those the
 * link names. Null for anything else, and for the own server (its rooms are
 * found by the directory). Used by: QuickSwitcher (Spotchat, « Join »).
 */
export function parseRoomAddress(
  text: string,
  ownServer: string
): { roomId: string; via: readonly string[] } | null {
  const typed = text.trim()
  const room = typedRoom(typed)
  if (room?.kind !== 'room') return null
  if (OPAQUE_ID.test(room.roomId))
    return typed.startsWith('https://') ? opaqueRoom(room, ownServer) : null
  if (!ROOM_ADDRESS.test(room.roomId)) return null
  const server = room.roomId.slice(room.roomId.indexOf(':') + 1)
  if (server === ownServer) return null
  return { roomId: room.roomId, via: [...new Set([server, ...room.via])] }
}
