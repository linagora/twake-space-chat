import { type IStateEvent } from 'matrix-js-sdk/lib/sync-accumulator'

import { isRecord } from '@/domain/json'
import { ADMIN_LEVEL } from '@/domain/roomManagement'

import { hasCreators } from './roomPermissions'

/** Who owns a room: the creators of a room v12 and whoever is at the top level. */
export interface RoomOwners {
  creatorIds: readonly string[]
  adminIds: readonly string[]
}

function readCreators(create: IStateEvent): string[] {
  if (!hasCreators(String(create.content.room_version ?? '1'))) return []
  const extra: unknown = create.content.additional_creators
  return [
    create.sender,
    ...(Array.isArray(extra)
      ? extra.filter((id): id is string => typeof id === 'string')
      : [])
  ]
}

function readAdmins(levels: IStateEvent): string[] {
  const users: unknown = levels.content.users
  return Object.entries(isRecord(users) ? users : {})
    .filter(([, level]) => typeof level === 'number' && level >= ADMIN_LEVEL)
    .map(([id]) => id)
}

/**
 * The owners after these state events; a response that carries neither the
 * `m.room.create` nor the `m.room.power_levels` keeps the previous ones.
 */
export function readOwners(
  events: readonly IStateEvent[],
  previous?: Partial<RoomOwners>
): RoomOwners {
  const create = events.find(event => event.type === 'm.room.create')
  const levels = events.findLast(event => event.type === 'm.room.power_levels')
  return {
    creatorIds: create ? readCreators(create) : (previous?.creatorIds ?? []),
    adminIds: levels ? readAdmins(levels) : (previous?.adminIds ?? [])
  }
}

export function isOwner(owners: RoomOwners, userId: string): boolean {
  return owners.creatorIds.includes(userId) || owners.adminIds.includes(userId)
}

/** A switch of the owner as its latest state event set it, and who sent it. */
export interface OwnerSwitch {
  sender: string
  on: boolean
}

/** The switch is on, and an owner of now sent it: any other event is the default. */
export function isSwitchedByOwner(
  owners: RoomOwners,
  switched: OwnerSwitch | undefined
): boolean {
  return switched?.on === true && isOwner(owners, switched.sender)
}
