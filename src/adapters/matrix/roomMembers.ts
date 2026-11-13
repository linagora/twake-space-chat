import { KnownMembership, type MatrixClient, type Room } from 'matrix-js-sdk'

import {
  computeRole,
  type FollowRequest,
  type RoomMemberDetail
} from '@/domain/roomManagement'

import { isBotMember } from './botCommands'
import { toPerson } from './members'
import { readPowerLevel } from './powerLevels'
import {
  creatorsOf,
  ownersOf,
  powerLevelsOf,
  spaceBridgeOf
} from './roomPermissions'

/** Sliding sync loads members lazily: the list needs the full one. */
async function loadedRoom(
  client: MatrixClient,
  roomId: string
): Promise<Room | null> {
  const room = client.getRoom(roomId)
  if (!room) return null
  // eslint-disable-next-line no-restricted-syntax -- expected: the members already known are shown when the full list fails
  await room.loadMembersIfNeeded().catch(() => undefined)
  return room
}

export async function readMembers(
  client: MatrixClient,
  roomId: string
): Promise<RoomMemberDetail[]> {
  const room = await loadedRoom(client, roomId)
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
