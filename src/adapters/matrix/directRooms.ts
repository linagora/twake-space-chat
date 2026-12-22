import {
  EventType,
  KnownMembership,
  Preset,
  type MatrixClient,
  type Room
} from 'matrix-js-sdk'

import { type RoomManagementError } from '@/application/ports/RoomManagement'
import { expected, ignoreExpected } from '@/domain/expected'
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

async function rememberDirectRoom(
  client: MatrixClient,
  userId: string,
  roomId: string
): Promise<void> {
  if (readDirectRooms(client)[userId]?.includes(roomId)) return
  await addDirectRoom(client, userId, roomId).catch(
    expected('the room is found, m.direct is a convenience')
  )
}

async function inviteBack(
  client: MatrixClient,
  userId: string,
  roomId: string
): Promise<boolean> {
  const back = await attempt(() => client.invite(roomId, userId))
  if (back.ok) await rememberDirectRoom(client, userId, roomId)
  return back.ok
}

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

export interface DirectScope {
  quietIds: readonly string[]
  discovery?: RoomDiscovery
}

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

function isNoPair(
  client: MatrixClient,
  roomId: string,
  quietIds: readonly string[]
): boolean {
  return !!client.getRoom(roomId) && !peerOf(client, roomId, quietIds)
}

function readBackgroundWorld(
  client: MatrixClient,
  discovery: RoomDiscovery | undefined
): Promise<DirectWorld | undefined> {
  return discovery
    ? readWorld(client, discovery, Date.now() + CLICK_DEADLINE_MS, false)
    : Promise.resolve(undefined)
}

async function conversationOf(
  client: MatrixClient,
  roomId: string,
  { quietIds, discovery }: DirectScope
): Promise<{ peerId: string; found: ExistingRoom } | null> {
  if (isNoPair(client, roomId, quietIds)) return null
  const world = await readBackgroundWorld(client, discovery)
  const guess = peerOf(client, roomId, quietIds, world)
  if (!guess) return null
  if (world && discovery) {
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
  } catch (error) {
    ignoreExpected(error, 'the open of the room never depends on its adoption')
    // Nothing to report
  }
}

export async function createDirectRoom(
  client: MatrixClient,
  userId: string,
  options: { isEncrypted?: boolean },
  { quietIds, discovery }: DirectScope
): Promise<CreateRoomResult<RoomManagementError>> {
  const prepared = await prepareWorld(client, userId, discovery)
  if (!prepared.ok) return prepared
  const existing = await existingDirectRoom(
    client,
    userId,
    quietIds,
    prepared.world
  )
  if (existing && !existing.isPeerGone) {
    await adoptConversationRoom(client, userId, existing.roomId)
    return { ok: true, roomId: existing.roomId }
  }
  const found = await reuseOrAsk(client, userId, existing?.roomId)
  if (found) return found
  const unknown = await findUnknownUser(client, userId)
  if (unknown) {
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
      initial_state: options.isEncrypted === true ? [ENCRYPTION_STATE] : []
    })
    await addDirectRoom(client, userId, roomId)
    return { ok: true, roomId }
  } catch (error) {
    return { ok: false, error: toError(error) }
  }
}
