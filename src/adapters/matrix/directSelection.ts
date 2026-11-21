import { KnownMembership, type MatrixClient, type Room } from 'matrix-js-sdk'

import { isPeerPresent, isUnnamedPairWith, spaceChildren } from './directPairs'
import { hasDirectInvitation } from './directRoomHistory'
import { type DirectWorld } from './directWorld'
import { findLastMessage } from './readMessages'
import { readDirectFromInvites, readDirectRooms } from './roomFlags'

/** The room with the latest message; one without any comes last. */
function latestRoom(rooms: Room[]): Room | undefined {
  const sent = (room: Room): number => findLastMessage(room)?.getTs() ?? -1
  return rooms.reduce<Room | undefined>(
    (best, room) => (best && sent(best) >= sent(room) ? best : room),
    undefined
  )
}

/**
 * A room of m.direct or of an is_direct invitation that holds a message
 * comes first: once D679 migrated a pair, m.direct names its room and an
 * archived room of two with a later message must not take over.
 */
function chooseRoom(rooms: Room[], flagged: Set<string>): Room | undefined {
  const spoken = rooms.filter(
    room => flagged.has(room.roomId) && findLastMessage(room)
  )
  return latestRoom(spoken.length > 0 ? spoken : rooms)
}

export interface ExistingRoom {
  roomId: string
  isPeerGone: boolean
  /** Every room of the user that may be the conversation with them. */
  candidates: Room[]
}

/**
 * The rooms the user is in that may be the conversation with this user: those
 * of m.direct, of an is_direct invitation (m.direct may lack them) and the
 * unnamed rooms of two (a client that never wrote m.direct). `flagged` holds
 * the ids of the first two.
 */
function candidatesWith(
  client: MatrixClient,
  userId: string,
  listenerId: string | null,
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
        !channels.has(room.roomId) &&
        isUnnamedPairWith(room, userId, listenerId)
    )
  const candidates = [
    ...new Set([...[...flagged].map(id => client.getRoom(id)), ...pairs])
  ].filter(
    (room): room is Room => room?.getMyMembership() === KnownMembership.Join
  )
  return { flagged, candidates }
}

/**
 * Rule 1: when no flagged room holds a message, a room of two whose first
 * events hold their is_direct invitation is the original conversation,
 * though m.direct lost it and renames hid the invitation from the sync.
 */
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

/**
 * The direct room with this user the user is in: the one where the other is
 * `present` first, then `chooseRoom`: `present` when the other
 * joined it, is invited, or is not loaded yet ($LAZY: a person who sent
 * nothing lately) while the room counts two people; else gone (they left,
 * or their leave is out of the sync). Null when the user is in none.
 */
export async function existingDirectRoom(
  client: MatrixClient,
  userId: string,
  listenerId: string | null,
  world?: Pick<DirectWorld, 'direct' | 'channels'>
): Promise<ExistingRoom | null> {
  const { flagged, candidates } = candidatesWith(
    client,
    userId,
    listenerId,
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
