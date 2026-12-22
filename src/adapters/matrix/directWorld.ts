import { EventType, type MatrixClient } from 'matrix-js-sdk'

import { directFrom, directUserByRoom, readDirectRooms } from './roomFlags'
import { type IndexedRoomPeople } from './roomIndex'

export interface RoomDiscovery {
  fetchIndex(
    until?: number,
    isForced?: boolean
  ): Promise<ReadonlyMap<string, IndexedRoomPeople>>
  saveCandidateRooms(roomIds: readonly string[], until?: number): Promise<void>
}

export const CLICK_DEADLINE_MS = 20_000

export function withinDeadline<T>(
  promise: Promise<T>,
  until: number
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => {
        reject(new Error('The wait for the rooms went past its deadline'))
      },
      Math.max(until - Date.now(), 0)
    )
  })
  return Promise.race([promise, late]).finally(() => {
    clearTimeout(timer)
  })
}

export interface DirectWorld {
  direct: Record<string, string[]>
  channels: ReadonlySet<string>
  index: ReadonlyMap<string, IndexedRoomPeople>
}

export async function readWorld(
  client: MatrixClient,
  discovery: RoomDiscovery,
  until: number,
  isForced = true
): Promise<DirectWorld> {
  const [index, direct] = await Promise.all([
    discovery.fetchIndex(until, isForced),
    client.getAccountData(EventType.Direct)
      ? readDirectRooms(client)
      : client.getAccountDataFromServer(EventType.Direct).then(directFrom)
  ])
  const channels = new Set([...index.values()].flatMap(room => room.children))
  return { direct, channels, index }
}

export function indexedCandidates(
  world: DirectWorld,
  userId: string
): string[] {
  const flagged = (world.direct[userId] ?? []).filter(id => world.index.has(id))
  const pairs = [...world.index]
    .filter(
      ([roomId, room]) =>
        !world.channels.has(roomId) &&
        !room.isNamed &&
        room.people === 2 &&
        room.heroes.includes(userId)
    )
    .map(([roomId]) => roomId)
  return [...new Set([...flagged, ...pairs])]
}

export function indexedPeer(
  world: DirectWorld,
  roomId: string
): string | undefined {
  const room = world.index.get(roomId)
  return (
    directUserByRoom(world.direct).get(roomId) ??
    (room && !room.isNamed && room.people === 2 && !world.channels.has(roomId)
      ? room.heroes[0]
      : undefined)
  )
}

export async function bringRooms(
  client: MatrixClient,
  discovery: RoomDiscovery,
  roomIds: readonly string[],
  until: number
): Promise<void> {
  const missing = [...new Set(roomIds)].filter(id => !client.getRoom(id))
  if (missing.length > 0) await discovery.saveCandidateRooms(missing, until)
}
