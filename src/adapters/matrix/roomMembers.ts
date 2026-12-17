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

const loading = new WeakMap<Room, Promise<void>>()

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
  if (strict && !room.membersLoaded()) throw new Error('members_incomplete')
  return room
}

function loadOnce(client: MatrixClient, room: Room): Promise<void> {
  const pending = loading.get(room)
  if (pending) return pending
  const load = loadAllMembers(client, room).finally(() => {
    loading.delete(room)
  })
  loading.set(room, load)
  return load
}

async function loadAllMembers(client: MatrixClient, room: Room): Promise<void> {
  const state = liveState(room)
  if (!state) throw new Error('no_live_state')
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
  state.markOutOfBandMembersStarted()
  state.setOutOfBandMembers(chunk.map(client.getEventMapper()))
  room.recalculate()
}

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
