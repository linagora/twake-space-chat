import {
  type IStateEventWithRoomId,
  KnownMembership,
  type MatrixClient,
  Method,
  type Room
} from 'matrix-js-sdk'

import { REQUEST_TIMEOUT_MS } from '@/adapters/http'
import { type MembersOptions } from '@/application/ports/RoomManagement'
import {
  computeRole,
  type FollowRequest,
  type RoomMemberDetail
} from '@/domain/roomManagement'

import { isBotMember } from './botCommands'
import { liveState } from './liveState'
import { toPerson } from './members'
import { readPowerLevel } from './powerLevels'
import {
  creatorsOf,
  ownersOf,
  powerLevelsOf,
  spaceBridgeOf
} from './roomPermissions'

/**
 * The /members request of each room under way: every load of the room at the
 * same time awaits it rather than send its own. Dropped once settled, so that
 * a failed one is asked again by the next load.
 */
const loading = new WeakMap<Room, Promise<void>>()

/**
 * The room with its full member list: sliding sync loads members lazily.
 * When the members request fails or exceeds REQUEST_TIMEOUT_MS, the members
 * already known by default (the screens that read them never go empty);
 * `strict` (the Members tab) rejects instead, and never takes a partial list
 * for the full one (#1361).
 */
export async function loadedRoom(
  client: MatrixClient,
  roomId: string,
  strict = false
): Promise<Room | null> {
  const room = client.getRoom(roomId)
  if (!room) return null
  if (room.membersLoaded()) return room
  try {
    await loadOnce(client, room)
  } catch (error) {
    if (strict) throw error
  }
  // A load of the SDK at the same time may have reset the state of ours
  if (strict && !room.membersLoaded()) throw new Error('members_incomplete')
  return room
}

/** The /members request of the room under way, or a new one. */
function loadOnce(client: MatrixClient, room: Room): Promise<void> {
  const pending = loading.get(room)
  if (pending) return pending
  const load = loadAllMembers(client, room).finally(() => {
    loading.delete(room)
  })
  loading.set(room, load)
  return load
}

/**
 * Asks `/members` here rather than through `room.loadMembersIfNeeded`, which
 * has no time limit and hands every later call the same pending request: one
 * request the network held kept the list empty for good (#1361). A failure
 * leaves the room not loaded, so the next load asks again; it never resets
 * the state, which would drop the answer of a load of the SDK at the same
 * time.
 */
async function loadAllMembers(client: MatrixClient, room: Room): Promise<void> {
  const state = liveState(room)
  if (!state) throw new Error('no_live_state')
  // Members that arrive by sync meanwhile supersede those of the answer
  state.markOutOfBandMembersStarted()
  const { chunk } = await client.http.authedRequest<{
    chunk: IStateEventWithRoomId[]
  }>(
    Method.Get,
    `/rooms/${encodeURIComponent(room.roomId)}/members`,
    { not_membership: KnownMembership.Leave },
    undefined,
    { localTimeoutMs: REQUEST_TIMEOUT_MS }
  )
  // Again: a failed load of the SDK meanwhile set the state back to not started
  state.markOutOfBandMembersStarted()
  state.setOutOfBandMembers(chunk.map(client.getEventMapper()))
  // The name of a room without one is made of its members
  room.recalculate()
}

/**
 * The joined and invited members of a room, highest level first: the members
 * already known when the full list cannot be read, unless `strict`, which
 * rejects (#1361).
 */
export async function readMembers(
  client: MatrixClient,
  roomId: string,
  { strict = false, knownOnly = false }: MembersOptions = {}
): Promise<RoomMemberDetail[]> {
  const room = knownOnly
    ? client.getRoom(roomId)
    : await loadedRoom(client, roomId, strict)
  if (!room) return []
  const eventsDefault = readPowerLevel(powerLevelsOf(room), 'events_default')
  const creators = creatorsOf(room)
  const owners = ownersOf(room)
  const bridge = spaceBridgeOf(room)
  return room
    .getMembers()
    .filter(
      member =>
        member.userId !== bridge &&
        (member.membership === KnownMembership.Join ||
          member.membership === KnownMembership.Invite)
    )
    .map(member => ({
      ...toPerson(member),
      powerLevel: member.powerLevel,
      role: computeRole(member.powerLevel),
      isInvited: member.membership === KnownMembership.Invite,
      isBot: isBotMember(room, member.userId),
      isReadOnly: member.powerLevel < eventsDefault,
      isCreator: creators.has(member.userId),
      isOwner: owners.has(member.userId)
    }))
    .sort((a, b) => b.powerLevel - a.powerLevel || a.name.localeCompare(b.name))
}

export async function readBannedMembers(
  client: MatrixClient,
  roomId: string
): Promise<RoomMemberDetail[]> {
  const room = await loadedRoom(client, roomId)
  if (!room) return []
  const eventsDefault = readPowerLevel(powerLevelsOf(room), 'events_default')
  const creators = creatorsOf(room)
  const owners = ownersOf(room)
  return room
    .getMembers()
    .filter(member => member.membership === KnownMembership.Ban)
    .map(member => ({
      ...toPerson(member),
      powerLevel: member.powerLevel,
      role: computeRole(member.powerLevel),
      isInvited: false,
      isBot: false,
      isReadOnly: member.powerLevel < eventsDefault,
      isCreator: creators.has(member.userId),
      isOwner: owners.has(member.userId)
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export async function readFollowRequests(
  client: MatrixClient,
  roomId: string
): Promise<FollowRequest[]> {
  const room = await loadedRoom(client, roomId)
  if (!room) return []
  return room
    .getMembers()
    .filter(member => member.membership === KnownMembership.Knock)
    .map(member => {
      const person = toPerson(member)
      return {
        userId: person.userId,
        name: person.name,
        avatarUrl: person.avatarUrl
      }
    })
}
