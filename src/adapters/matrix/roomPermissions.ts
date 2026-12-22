import {
  EventType,
  HistoryVisibility,
  JoinRule,
  KnownMembership,
  type Room
} from 'matrix-js-sdk'

import { CALL_MEMBER_TYPE } from '@/domain/extensions'
import { isRecord } from '@/domain/json'
import {
  ADMIN_LEVEL,
  HANDED_OVER_OWNER_LEVEL,
  NO_ACTION_LEVELS,
  NO_PERMISSIONS,
  type ActionLevels,
  type RoomPermissions
} from '@/domain/roomManagement'

import { liveState } from './liveState'
import { readPowerLevel } from './powerLevels'
import { spaceLinksOf } from './spaceLinks'

const SPACE_ALIAS_PREFIX = '#twake-space-'

export function isSpaceManaged(alias: string | null): boolean {
  return alias?.startsWith(SPACE_ALIAS_PREFIX) === true
}

export function spaceBridgeOf(room: Room): string | null {
  const creator = (r: Room | null | undefined): string | null =>
    liveState(r)?.getStateEvents(EventType.RoomCreate, '')?.getSender() ?? null
  if (isSpaceManaged(room.getCanonicalAlias())) return creator(room)
  const held = spaceLinksOf(room.client, room.roomId)
    .map(link => room.client.getRoom(link.space))
    .find(space => isSpaceManaged(space?.getCanonicalAlias() ?? null))
  return creator(held)
}

export function powerLevelsOf(room: Room): Record<string, unknown> {
  return (
    liveState(room)
      ?.getStateEvents(EventType.RoomPowerLevels, '')
      ?.getContent() ?? {}
  )
}

function roomVersionOf(room: Room): string {
  const content = liveState(room)
    ?.getStateEvents(EventType.RoomCreate, '')
    ?.getContent()
  return String(content?.room_version ?? '1')
}

export function hasCreators(version: string): boolean {
  return Number.parseInt(version, 10) >= 12 || version.includes('hydra')
}

export function ownershipTransferContent(
  content: Record<string, unknown>,
  ownerId: string,
  targetId: string
): Record<string, unknown> {
  const users: unknown = content.users
  return {
    ...content,
    users: {
      ...(typeof users === 'object' && users !== null ? users : {}),
      [targetId]: ADMIN_LEVEL,
      [ownerId]: HANDED_OVER_OWNER_LEVEL
    }
  }
}

export function membersAddChannelsContent(
  content: Record<string, unknown>,
  enabled: boolean
): Record<string, unknown> {
  const { 'm.space.child': _removed, ...others } = isRecord(content.events)
    ? content.events
    : {}
  const usersDefault = content.users_default
  return {
    ...content,
    events: enabled
      ? {
          ...others,
          'm.space.child': typeof usersDefault === 'number' ? usersDefault : 0
        }
      : others
  }
}

export function creatorsOf(room: Room): Set<string> {
  const create = liveState(room)?.getStateEvents(EventType.RoomCreate, '')
  const content = create?.getContent()
  const isV12 = hasCreators(roomVersionOf(room))
  const extra: unknown = content?.additional_creators
  const sender = create?.getSender()
  return new Set(
    isV12
      ? [
          ...(sender ? [sender] : []),
          ...(Array.isArray(extra)
            ? extra.filter((id): id is string => typeof id === 'string')
            : [])
        ]
      : []
  )
}

export function ownersOf(room: Room): Set<string> {
  if (hasCreators(roomVersionOf(room))) return creatorsOf(room)
  const admins = room
    .getMembers()
    .filter(
      m => m.membership === KnownMembership.Join && m.powerLevel >= ADMIN_LEVEL
    )
    .map(m => m.userId)
  return new Set(admins.length === 1 ? admins : [])
}

export function readActionLevels(room: Room | null): ActionLevels {
  if (!room) return NO_ACTION_LEVELS
  const levels = powerLevelsOf(room)
  const named = (key: string): number =>
    typeof levels[key] === 'number' ? levels[key] : 50
  const state = (type: string): number => {
    const level = isRecord(levels.events) ? levels.events[type] : undefined
    return typeof level === 'number' ? level : named('state_default')
  }
  return {
    removeMember: named('kick'),
    deleteMessages: named('redact'),
    pinMessage: state(EventType.RoomPinnedEvents),
    startCall: state(CALL_MEMBER_TYPE),
    changeName: state(EventType.RoomName),
    changeDescription: state(EventType.RoomTopic),
    changeAvatar: state(EventType.RoomAvatar),
    changeHistory: state(EventType.RoomHistoryVisibility),
    assignRoles: state(EventType.RoomPowerLevels)
  }
}

type RoomState = NonNullable<ReturnType<typeof liveState>>

function mayEncrypt(room: Room, state: RoomState, userId: string): boolean {
  return (
    !room.isSpaceRoom() &&
    state.maySendStateEvent(EventType.RoomEncryption, userId) &&
    room.getJoinRule() !== JoinRule.Public &&
    room.getHistoryVisibility() !== HistoryVisibility.WorldReadable
  )
}

function isSoleOwner(room: Room): boolean {
  return (
    room
      .getMembers()
      .filter(
        member =>
          member.membership === KnownMembership.Join &&
          member.powerLevel >= ADMIN_LEVEL
      ).length === 1
  )
}

function ownershipPermissions(
  room: Room,
  state: RoomState,
  userId: string,
  level: number,
  isManagedBySpace: boolean
): Pick<RoomPermissions, 'canTransferOwnership' | 'canAddOwner'> {
  const isOwner = !isManagedBySpace && level >= ADMIN_LEVEL
  const isV12 = hasCreators(roomVersionOf(room))
  return {
    canTransferOwnership: isOwner && !isV12 && isSoleOwner(room),
    canAddOwner:
      isOwner &&
      isV12 &&
      state.maySendStateEvent(EventType.RoomPowerLevels, userId)
  }
}

export function readPermissions(
  room: Room | null,
  userId: string
): RoomPermissions {
  const state = liveState(room)
  if (!room || !state) return NO_PERMISSIONS
  const level = room.getMember(userId)?.powerLevel ?? 0
  const isManagedBySpace = isSpaceManaged(room.getCanonicalAlias())
  const readOnlyLevel =
    readPowerLevel(powerLevelsOf(room), 'events_default') - 1
  return {
    canInvite: !isManagedBySpace && room.canInvite(userId),
    canRemove:
      !isManagedBySpace && state.hasSufficientPowerLevelFor('kick', level),
    canBan: !isManagedBySpace && state.hasSufficientPowerLevelFor('ban', level),
    canSetLevels: state.maySendStateEvent(EventType.RoomPowerLevels, userId),
    canRedact: state.hasSufficientPowerLevelFor('redact', level),
    readOnlyLevel,
    defaultLevel: readPowerLevel(powerLevelsOf(room), 'users_default'),
    canEditSettings: state.maySendStateEvent(EventType.RoomName, userId),
    canEncrypt: mayEncrypt(room, state, userId),
    canSetJoinRules: state.maySendStateEvent(EventType.RoomJoinRules, userId),
    canSetListing: state.maySendStateEvent(
      EventType.RoomCanonicalAlias,
      userId
    ),
    canAddChildren:
      room.isSpaceRoom() &&
      state.maySendStateEvent(EventType.SpaceChild, userId),
    ownPowerLevel: level,
    canMentionEveryone: state.mayTriggerNotifOfType('room', userId),
    isManagedBySpace,
    ...ownershipPermissions(room, state, userId, level, isManagedBySpace)
  }
}
