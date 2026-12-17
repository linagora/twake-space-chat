import { type RoomInfo } from './message'
import { safeDecode } from './safeDecode'

const BASE = 'https://matrix.to/#/'
const APP_ROOM = /^\/rooms\/([^/?#]+)$/

export function messageLink(
  origin: string,
  roomId: string,
  eventId: string
): string {
  return `${origin}/rooms/${encodeURIComponent(roomId)}?event=${encodeURIComponent(eventId)}`
}

export function roomLink(
  origin: string,
  roomId: string,
  via: readonly string[] = []
): string {
  const query = new URLSearchParams(via.map(server => ['via', server]))
  const search = via.length > 0 ? `?${query.toString()}` : ''
  return `${origin}/rooms/${encodeURIComponent(roomId)}${search}`
}

export function shareLinkOf(
  origin: string,
  info: Pick<RoomInfo, 'roomId' | 'shareAlias' | 'shareVia'>
): string {
  return info.shareAlias
    ? roomLink(origin, info.shareAlias)
    : roomLink(origin, info.roomId, info.shareVia)
}

export function userPermalink(userId: string): string {
  return `${BASE}${encodeURIComponent(userId)}`
}

export function roomPermalink(aliasOrId: string): string {
  return `${BASE}${encodeURIComponent(aliasOrId)}`
}

export type ParsedPermalink =
  | { kind: 'user'; userId: string }
  | {
      kind: 'room'
      roomId: string
      eventId: string | null
      via: readonly string[]
    }

const USER_LINK = /^https:\/\/matrix\.to\/#\/((?:@|%40)[^/?]+)/
const ROOM_LINK =
  /^https:\/\/matrix\.to\/#\/((?:!|%21|#|%23)[^/?]+)(?:\/((?:\$|%24)[^/?]+))?(?:\?(.*))?/

function appLink(url: URL, rawRoomId: string): ParsedPermalink | null {
  const roomId = safeDecode(rawRoomId)
  if (roomId === null) return null
  return {
    kind: 'room',
    roomId,
    eventId: url.searchParams.get('event'),
    via: url.searchParams.getAll('via')
  }
}

function matrixRoomLink(href: string): ParsedPermalink | null {
  const [, rawRoomId, rawEventId, query] = ROOM_LINK.exec(href) ?? []
  const roomId = safeDecode(rawRoomId ?? '')
  const eventId = rawEventId === undefined ? null : safeDecode(rawEventId)
  if (!roomId || (rawEventId !== undefined && eventId === null)) return null
  return {
    kind: 'room',
    roomId,
    eventId,
    via: new URLSearchParams(query).getAll('via')
  }
}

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
const OPAQUE_ID = /^![^\s:/?#]+$/

function typedRoom(typed: string): ParsedPermalink | null {
  if (!typed.startsWith('https://'))
    return { kind: 'room', roomId: typed, eventId: null, via: [] }
  const link = parsePermalink(typed, '')
  return link?.kind === 'room' && link.eventId === null ? link : null
}

function opaqueRoom(
  room: { roomId: string; via: readonly string[] },
  ownServer: string
): { roomId: string; via: readonly string[] } | null {
  const via = [...new Set(room.via)]
  return via.some(server => server !== ownServer)
    ? { roomId: room.roomId, via }
    : null
}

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
