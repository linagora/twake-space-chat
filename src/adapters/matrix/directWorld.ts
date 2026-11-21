import { EventType, type MatrixClient } from 'matrix-js-sdk'

import { directFrom, directUserByRoom, readDirectRooms } from './roomFlags'
import { type IndexedRoomPeople } from './roomIndex'

/**
 * What a client that has not received every room still needs to choose the
 * conversation with a person (PR #1379): the room index (every joined room of
 * the account, asked from the start) and the repository that subscribes to
 * the rooms the client lacks and answers once a response brought them.
 */
export interface RoomDiscovery {
  /**
   * `until`: the time, in ms, past which the wait fails. `isForced` false: it
   * waits for the index the list asks once settled, and asks none.
   */
  fetchIndex(
    until?: number,
    isForced?: boolean
  ): Promise<ReadonlyMap<string, IndexedRoomPeople>>
  saveCandidateRooms(roomIds: readonly string[], until?: number): Promise<void>
}

/** One deadline per click: first response, index and candidates in all. */
export const CLICK_DEADLINE_MS = 20_000

/** Fails once `until` has passed; the promise itself is left to end alone. */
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
  /** m.direct: the server copy until the sync has brought the local one. */
  direct: Record<string, string[]>
  /** The rooms a space lists as its children, the client holding it or not. */
  channels: ReadonlySet<string>
  index: ReadonlyMap<string, IndexedRoomPeople>
}

/** Throws when the index or the server copy of m.direct cannot be read. */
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

/**
 * The rooms of the index that may be the conversation with this person:
 * those of m.direct, and the rooms of two with no name of their own where
 * they are the other one, no space lists. A superset: the rule of the
 * adapter runs on the rooms the client holds.
 */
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

/** The person of a room the client does not hold, as the index tells it. */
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

/** Subscribes to the rooms the client lacks and waits until it holds them. */
export async function bringRooms(
  client: MatrixClient,
  discovery: RoomDiscovery,
  roomIds: readonly string[],
  until: number
): Promise<void> {
  const missing = [...new Set(roomIds)].filter(id => !client.getRoom(id))
  if (missing.length > 0) await discovery.saveCandidateRooms(missing, until)
}
