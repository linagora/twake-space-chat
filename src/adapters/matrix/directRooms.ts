import {
  EventTimeline,
  EventType,
  KnownMembership,
  Preset,
  type MatrixClient,
  type Room
} from 'matrix-js-sdk'

import { type RoomManagementError } from '@/application/ports/RoomManagement'
import { CALL_MEMBER_TYPE } from '@/domain/extensions'
import { type CreateRoomResult } from '@/domain/roomManagement'

import { findLastMessage } from './readMessages'
import { ENCRYPTION_STATE } from './roomCreation'
import {
  addDirectRoom,
  directPeerGuess,
  readDirectFromInvites,
  readDirectRooms
} from './roomFlags'
import { findUnknownUser } from './roomInvites'
import { attempt, toError } from './roomManagementSupport'

/** The other joined, is invited, or is not loaded yet in a room of two. */
function isPeerPresent(room: Room | null, userId: string): boolean {
  const other = room?.getMember(userId)?.membership
  return (
    other === KnownMembership.Join ||
    other === KnownMembership.Invite ||
    (other === undefined && (room?.getInvitedAndJoinedMemberCount() ?? 0) >= 2)
  )
}

/**
 * The rooms a space of the user lists as its children: channels, even with
 * no `m.space.parent` of their own. A removed link has an empty content.
 */
function spaceChildren(client: MatrixClient): Set<string> {
  return new Set(
    client
      .getRooms()
      .filter(room => room.isSpaceRoom())
      .flatMap(space =>
        (
          space
            .getLiveTimeline()
            .getState(EventTimeline.FORWARDS)
            ?.getStateEvents(EventType.SpaceChild) ?? []
        )
          .filter(link => Object.keys(link.getContent()).length > 0)
          .map(link => link.getStateKey() ?? '')
      )
  )
}

/** A room of the two of us, class B of D679: a conversation, not a group. */
function isUnnamedPairWith(room: Room, userId: string): boolean {
  return (
    isPlainRoom(room) &&
    room.getInvitedAndJoinedMemberCount() === 2 &&
    directPeerGuess(room, room.myUserId) === userId
  )
}

/**
 * No name, topic, avatar, space link nor type (space, voice room,
 * broadcast), and invite only: no join rule event is `invite` by the spec.
 */
function isPlainRoom(room: Room): boolean {
  const state = room.getLiveTimeline().getState(EventTimeline.FORWARDS)
  const read = (type: string, key: string): unknown =>
    state?.getStateEvents(type, '')?.getContent()[key]
  return (
    PAIR_MARKS.every(([type, key]) => !read(type, key)) &&
    // A removed link is an event with an empty content
    !state
      ?.getStateEvents(EventType.SpaceParent)
      .some(link => Object.keys(link.getContent()).length > 0) &&
    (read(EventType.RoomJoinRules, 'join_rule') ?? 'invite') === 'invite'
  )
}

/** What makes a room of two a group: its type, name, topic or avatar. */
const PAIR_MARKS = [
  [EventType.RoomCreate, 'type'],
  [EventType.RoomName, 'name'],
  [EventType.RoomTopic, 'topic'],
  [EventType.RoomAvatar, 'url']
] as const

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

/**
 * The direct room with this user the user is in: those of m.direct, of an
 * is_direct invitation (m.direct may lack them) and the unnamed rooms of
 * two (a client that never wrote m.direct). The one where the other is
 * `present` first, then `chooseRoom`: `present` when the other
 * joined it, is invited, or is not loaded yet ($LAZY: a person who sent
 * nothing lately) while the room counts two people; else gone (they left,
 * or their leave is out of the sync). Null when the user is in none.
 */
function existingDirectRoom(
  client: MatrixClient,
  userId: string
): { roomId: string; isPeerGone: boolean } | null {
  const direct: Record<string, string[] | undefined> = readDirectRooms(client)
  const invited = [...readDirectFromInvites(client)]
    .filter(([, peer]) => peer === userId)
    .map(([roomId]) => roomId)
  const ids = new Set([...(direct[userId] ?? []), ...invited])
  const channels = spaceChildren(client)
  const pairs = client
    .getRooms()
    .filter(
      room => !channels.has(room.roomId) && isUnnamedPairWith(room, userId)
    )
  const mine = [
    ...new Set([...[...ids].map(id => client.getRoom(id)), ...pairs])
  ].filter(
    (room): room is Room => room?.getMyMembership() === KnownMembership.Join
  )
  const present = mine.filter(room => isPeerPresent(room, userId))
  const room = chooseRoom(present.length > 0 ? present : mine, ids)
  return room ? { roomId: room.roomId, isPeerGone: present.length === 0 } : null
}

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

export function readDirectRoomId(
  client: MatrixClient,
  userId: string
): string | null {
  const existing = existingDirectRoom(client, userId)
  return existing && !existing.isPeerGone ? existing.roomId : null
}

export async function createDirectRoom(
  client: MatrixClient,
  userId: string,
  options: { isEncrypted?: boolean } = {}
): Promise<CreateRoomResult<RoomManagementError>> {
  const existing = existingDirectRoom(client, userId)
  // Listed in m.direct: little by little, the old groups of two become the
  // direct messages every client reads (D760)
  if (existing && !existing.isPeerGone) {
    await rememberDirectRoom(client, userId, existing.roomId)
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
