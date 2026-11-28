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
 * The room with its full member list: sliding sync loads members lazily.
 * Rejects when the members request fails or exceeds REQUEST_TIMEOUT_MS: the
 * screens say so rather than show the members already known as all (#1361).
 * With `orKnown`, the room comes back with the members already known instead.
 */
async function loadedRoom(
  client: MatrixClient,
  roomId: string,
  orKnown = false
): Promise<Room | null> {
  const room = client.getRoom(roomId)
  if (!room) return null
  if (room.membersLoaded()) return room
  try {
    await loadAllMembers(client, room)
  } catch (error) {
    if (!orKnown) throw error
  }
  return room
}

/**
 * Asks `/members` here rather than through `room.loadMembersIfNeeded`, which
 * has no time limit and hands every later call the same pending request: one
 * request the network held kept the list empty for good (#1361). A failed or
 * timed-out load marks the room as not loaded, so the next call asks again.
 */
async function loadAllMembers(client: MatrixClient, room: Room): Promise<void> {
  const state = liveState(room)
  // A room always has the state of its live timeline: no request without it
  if (!state) return
  state.markOutOfBandMembersStarted()
  try {
    const { chunk } = await client.http.authedRequest<{
      chunk: IStateEventWithRoomId[]
    }>(
      Method.Get,
      `/rooms/${encodeURIComponent(room.roomId)}/members`,
      { not_membership: KnownMembership.Leave },
      undefined,
      { localTimeoutMs: REQUEST_TIMEOUT_MS }
    )
    state.setOutOfBandMembers(chunk.map(client.getEventMapper()))
    // The name of a room without one is made of its members
    room.recalculate()
  } catch (error) {
    state.markOutOfBandMembersFailed()
    throw error
  }
}

/**
 * The joined and invited members of a room, highest level first. Rejects when
 * the full list cannot be read, unless `orKnown`: then the members already
 * known, for an action that only looks for one member (#1361).
 */
export async function readMembers(
  client: MatrixClient,
  roomId: string,
  { orKnown = false }: MembersOptions = {}
): Promise<RoomMemberDetail[]> {
  const room = await loadedRoom(client, roomId, orKnown)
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
