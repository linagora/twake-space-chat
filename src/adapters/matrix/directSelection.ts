import { KnownMembership, type MatrixClient, type Room } from 'matrix-js-sdk'

import { isPeerPresent, isUnnamedPairWith, spaceChildren } from './directPairs'
import { hasDirectInvitation } from './directRoomHistory'
import { type DirectWorld } from './directWorld'
import { findLastMessage } from './readMessages'
import { readDirectFromInvites, readDirectRooms } from './roomFlags'

function latestRoom(rooms: Room[]): Room | undefined {
  const sent = (room: Room): number => findLastMessage(room)?.getTs() ?? -1
  return rooms.reduce<Room | undefined>(
    (best, room) => (best && sent(best) >= sent(room) ? best : room),
    undefined
  )
}

function chooseRoom(rooms: Room[], flagged: Set<string>): Room | undefined {
  const spoken = rooms.filter(
    room => flagged.has(room.roomId) && findLastMessage(room)
  )
  return latestRoom(spoken.length > 0 ? spoken : rooms)
}

export interface ExistingRoom {
  roomId: string
  isPeerGone: boolean
  candidates: Room[]
}

function candidatesWith(
  client: MatrixClient,
  userId: string,
  quietIds: readonly string[],
  world?: Pick<DirectWorld, 'direct' | 'channels'>
): { flagged: Set<string>; candidates: Room[] } {
  const direct: Record<string, string[] | undefined> =
    world?.direct ?? readDirectRooms(client)
  const invited = [...readDirectFromInvites(client)]
    .filter(([, peer]) => peer === userId)
    .map(([roomId]) => roomId)
  const flagged = new Set([...(direct[userId] ?? []), ...invited])
  const channels = new Set([
    ...spaceChildren(client),
    ...(world?.channels ?? [])
  ])
  const pairs = client
    .getRooms()
    .filter(
      room =>
        !channels.has(room.roomId) && isUnnamedPairWith(room, userId, quietIds)
    )
  const candidates = [
    ...new Set([...[...flagged].map(id => client.getRoom(id)), ...pairs])
  ].filter(
    (room): room is Room => room?.getMyMembership() === KnownMembership.Join
  )
  return { flagged, candidates }
}

async function flaggedByHistory(
  client: MatrixClient,
  userId: string,
  rooms: Room[],
  flagged: Set<string>
): Promise<Set<string>> {
  if (rooms.some(room => flagged.has(room.roomId) && findLastMessage(room))) {
    return flagged
  }
  const pair: [string, string] = [client.getSafeUserId(), userId]
  const found = await Promise.all(
    rooms.map(
      async room =>
        !flagged.has(room.roomId) &&
        !!findLastMessage(room) &&
        (await hasDirectInvitation(client, room.roomId, pair))
    )
  )
  return new Set([
    ...flagged,
    ...rooms.filter((_, index) => found[index]).map(room => room.roomId)
  ])
}

export async function existingDirectRoom(
  client: MatrixClient,
  userId: string,
  quietIds: readonly string[],
  world?: Pick<DirectWorld, 'direct' | 'channels'>
): Promise<ExistingRoom | null> {
  const { flagged, candidates } = candidatesWith(
    client,
    userId,
    quietIds,
    world
  )
  const present = candidates.filter(room => isPeerPresent(room, userId))
  const pool = present.length > 0 ? present : candidates
  const room = chooseRoom(
    pool,
    await flaggedByHistory(client, userId, pool, flagged)
  )
  return room
    ? { roomId: room.roomId, isPeerGone: present.length === 0, candidates }
    : null
}
