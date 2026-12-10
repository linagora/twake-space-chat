import {
  EventType,
  KnownMembership,
  Preset,
  type MatrixClient,
  type Room
} from 'matrix-js-sdk'

import { type RoomManagementError } from '@/application/ports/RoomManagement'
import { CALL_MEMBER_TYPE } from '@/domain/extensions'
import {
  type ConversationLink,
  type CreateRoomResult
} from '@/domain/roomManagement'

import { isUnnamedPairWith, spaceChildren } from './directPairs'
import { adoptConversationRoom } from './directRoomCleanup'
import { existingDirectRoom, type ExistingRoom } from './directSelection'
import {
  bringRooms,
  CLICK_DEADLINE_MS,
  indexedCandidates,
  indexedPeer,
  readWorld,
  type DirectWorld,
  type RoomDiscovery
} from './directWorld'
import { findLastMessage } from './readMessages'
import { ENCRYPTION_STATE } from './roomCreation'
import {
  addDirectRoom,
  directPeerGuess,
  directUserByRoom,
  readDirectFromInvites,
  readDirectRooms
} from './roomFlags'
import { findUnknownUser } from './roomInvites'
import { attempt, toError } from './roomManagementSupport'

/**
 * Before a new room: the server copy of m.direct and the joined rooms, as
 * the sync may not have loaded them. Failing to ask is an error, never a
 * reason to make a second room.
 */
async function askServerForDirectRoom(
  client: MatrixClient,
  userId: string
): Promise<
  | { ok: true; roomId: string | null }
  | { ok: false; error: RoomManagementError }
> {
  try {
    const [direct, joined] = await Promise.all([
      client.getAccountDataFromServer(EventType.Direct),
      client.getJoinedRooms()
    ])
    const listed: unknown = (direct as Record<string, unknown> | null)?.[userId]
    const ids = Array.isArray(listed) ? (listed as unknown[]) : []
    const roomId = ids.findLast(
      (id): id is string =>
        typeof id === 'string' && joined.joined_rooms.includes(id)
    )
    return { ok: true, roomId: roomId ?? null }
  } catch (error) {
    return { ok: false, error: toError(error) }
  }
}

/** m.direct lacks the room found: written, so every client reads it as theirs. */
async function rememberDirectRoom(
  client: MatrixClient,
  userId: string,
  roomId: string
): Promise<void> {
  if (readDirectRooms(client)[userId]?.includes(roomId)) return
  // eslint-disable-next-line no-restricted-syntax -- expected: the room is found, m.direct is a convenience
  await addDirectRoom(client, userId, roomId).catch(() => undefined)
}

/**
 * They left (an assistant does on /delete): asked back into the same room,
 * never a second one beside it (D357). A new room only when the invitation
 * fails.
 */
async function inviteBack(
  client: MatrixClient,
  userId: string,
  roomId: string
): Promise<boolean> {
  const back = await attempt(() => client.invite(roomId, userId))
  // Read as theirs again by every client, if m.direct lacked it
  if (back.ok) await rememberDirectRoom(client, userId, roomId)
  return back.ok
}

/** The room to open before a new one: asked back, or found on the server. */
async function reuseOrAsk(
  client: MatrixClient,
  userId: string,
  goneRoomId: string | undefined
): Promise<CreateRoomResult<RoomManagementError> | null> {
  if (goneRoomId) {
    return (await inviteBack(client, userId, goneRoomId))
      ? { ok: true, roomId: goneRoomId }
      : null
  }
  const asked = await askServerForDirectRoom(client, userId)
  if (!asked.ok) return asked
  return asked.roomId ? { ok: true, roomId: asked.roomId } : null
}

export async function readDirectRoomId(
  client: MatrixClient,
  userId: string,
  quietIds: readonly string[]
): Promise<string | null> {
  const existing = await existingDirectRoom(client, userId, quietIds)
  return existing && !existing.isPeerGone ? existing.roomId : null
}

/**
 * The person a room of the user is the conversation candidate of: the one
 * m.direct or an is_direct invitation names, else the other of an unnamed
 * room of two that no space lists as a channel. A room the client does not
 * hold has the person the index tells.
 */
function peerOf(
  client: MatrixClient,
  roomId: string,
  quietIds: readonly string[],
  world?: DirectWorld
): string | undefined {
  const room = client.getRoom(roomId)
  if (!room) return world && indexedPeer(world, roomId)
  if (room.getMyMembership() !== (KnownMembership.Join as string))
    return undefined
  const named =
    directUserByRoom(world?.direct ?? readDirectRooms(client)).get(roomId) ??
    readDirectFromInvites(client).get(roomId)
  return named ?? pairPeer(client, room, quietIds, world)
}

/** The other of an unnamed room of two no space lists as a channel. */
function pairPeer(
  client: MatrixClient,
  room: Room,
  quietIds: readonly string[],
  world?: DirectWorld
): string | undefined {
  const guess = directPeerGuess(room, client.getSafeUserId())
  const isChannel =
    spaceChildren(client).has(room.roomId) || !!world?.channels.has(room.roomId)
  return guess && !isChannel && isUnnamedPairWith(room, guess, quietIds)
    ? guess
    : undefined
}

/** Who is no person, and the index and subscriptions of the account. */
export interface DirectScope {
  quietIds: readonly string[]
  /** Without it, the client is taken to hold every room. */
  discovery?: RoomDiscovery
}

/** The scope of an account: the listener and the side service are no person. */
export const directScopeOf = (options: {
  suggestionsUserId?: string | null
  sideServiceUserId?: string | null
  repository?: DirectScope['discovery']
}): DirectScope => ({
  quietIds: [options.suggestionsUserId, options.sideServiceUserId].filter(
    (id): id is string => !!id
  ),
  discovery: options.repository
})

/** Throws nothing: a failure to read the index or the sync is the error. */
async function prepareWorld(
  client: MatrixClient,
  userId: string,
  discovery?: RoomDiscovery
): Promise<
  | { ok: true; world: DirectWorld | undefined }
  | { ok: false; error: RoomManagementError }
> {
  if (!discovery) return { ok: true, world: undefined }
  const until = Date.now() + CLICK_DEADLINE_MS
  try {
    const world = await readWorld(client, discovery, until)
    await bringRooms(client, discovery, indexedCandidates(world, userId), until)
    return { ok: true, world }
  } catch (error) {
    return { ok: false, error: toError(error) }
  }
}

/** A room the client holds that leads to no person: nothing to wait for. */
function isNoPair(
  client: MatrixClient,
  roomId: string,
  quietIds: readonly string[]
): boolean {
  return !!client.getRoom(roomId) && !peerOf(client, roomId, quietIds)
}

/**
 * The index the list asks, waited for, never forced, with no deadline of
 * its own: it answers or fails with that index (D774).
 */
function readBackgroundWorld(
  client: MatrixClient,
  discovery: RoomDiscovery | undefined
): Promise<DirectWorld | undefined> {
  return discovery
    ? readWorld(client, discovery, Date.now() + CLICK_DEADLINE_MS, false)
    : Promise.resolve(undefined)
}

/**
 * The person of a room of two and the room that is the conversation with
 * them, chosen once the client holds every candidate (PR #1379). Throws when
 * the index or the sync fails: nothing is chosen on part of the rooms.
 */
async function conversationOf(
  client: MatrixClient,
  roomId: string,
  { quietIds, discovery }: DirectScope
): Promise<{ peerId: string; found: ExistingRoom } | null> {
  // What is no room of two waits for nothing; the others, for the index the
  // list asks (not forced: a click and a search alone do)
  if (isNoPair(client, roomId, quietIds)) return null
  const world = await readBackgroundWorld(client, discovery)
  const guess = peerOf(client, roomId, quietIds, world)
  if (!guess) return null
  if (world && discovery) {
    // The rooms are waited for from the answer of the index, not the open
    await bringRooms(
      client,
      discovery,
      [roomId, ...indexedCandidates(world, guess)],
      Date.now() + CLICK_DEADLINE_MS
    )
  }
  const peerId = peerOf(client, roomId, quietIds, world)
  const found = peerId
    ? await existingDirectRoom(client, peerId, quietIds, world)
    : null
  return peerId && found && !found.isPeerGone ? { peerId, found } : null
}

/**
 * Read only: the person of a room of two, the room that is the conversation
 * with them, and their other rooms of two that hold messages (the former
 * ones). Null for what leads to no person.
 */
export async function readConversationOf(
  client: MatrixClient,
  roomId: string,
  scope: DirectScope
): Promise<ConversationLink | null> {
  const link = await conversationOf(client, roomId, scope)
  if (!link) return null
  const { peerId, found } = link
  return {
    peerId,
    conversationRoomId: found.roomId,
    formerRoomIds: found.candidates
      .filter(
        room =>
          room.roomId !== found.roomId &&
          room.getInvitedAndJoinedMemberCount() === 2 &&
          findLastMessage(room)
      )
      .map(room => room.roomId)
  }
}

/**
 * A room of two opened from the list that the rule picks as the conversation
 * with its person is adopted as `createDirectRoom` does once it picked it,
 * with no room made and nobody asked back. Never throws.
 */
export async function adoptConversation(
  client: MatrixClient,
  roomId: string,
  scope: DirectScope
): Promise<void> {
  try {
    const link = await conversationOf(client, roomId, scope)
    if (link?.found.roomId === roomId) {
      await adoptConversationRoom(client, link.peerId, roomId)
    }
    // eslint-disable-next-line no-restricted-syntax -- expected: the open of the room never depends on its adoption
  } catch {
    // Nothing to report
  }
}

export async function createDirectRoom(
  client: MatrixClient,
  userId: string,
  options: { isEncrypted?: boolean },
  { quietIds, discovery }: DirectScope
): Promise<CreateRoomResult<RoomManagementError>> {
  // Chosen on every candidate the client holds: a failure is an error, never
  // a reason to open a room on part of them or to make a second one
  const prepared = await prepareWorld(client, userId, discovery)
  if (!prepared.ok) return prepared
  const existing = await existingDirectRoom(
    client,
    userId,
    quietIds,
    prepared.world
  )
  // Listed in m.direct: little by little, the old groups of two become the
  // direct messages every client reads (D773)
  if (existing && !existing.isPeerGone) {
    await adoptConversationRoom(client, userId, existing.roomId)
    return { ok: true, roomId: existing.roomId }
  }
  const found = await reuseOrAsk(client, userId, existing?.roomId)
  if (found) return found
  // Synapse makes the room before it invites, then waits minutes on a
  // server that does not answer: ask for their profile first (bounded by
  // the server), and make no room for an account nobody holds
  const unknown = await findUnknownUser(client, userId)
  if (unknown) {
    // A deactivated person: their old room stays readable (D673)
    return existing
      ? { ok: true, roomId: existing.roomId }
      : { ok: false, error: unknown }
  }
  return makeDirectRoom(client, userId, options)
}

async function makeDirectRoom(
  client: MatrixClient,
  userId: string,
  options: { isEncrypted?: boolean }
): Promise<CreateRoomResult<RoomManagementError>> {
  try {
    const { room_id: roomId } = await client.createRoom({
      is_direct: true,
      invite: [userId],
      preset: Preset.TrustedPrivateChat,
      power_level_content_override: { events: { [CALL_MEMBER_TYPE]: 0 } },
      // In the clear unless asked; turned on later from its info (D203)
      initial_state: options.isEncrypted === true ? [ENCRYPTION_STATE] : []
    })
    // m.direct: how every client knows the room is a conversation with them
    await addDirectRoom(client, userId, roomId)
    return { ok: true, roomId }
  } catch (error) {
    return { ok: false, error: toError(error) }
  }
}
