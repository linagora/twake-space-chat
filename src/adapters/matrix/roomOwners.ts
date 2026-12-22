import { type IStateEvent } from 'matrix-js-sdk/lib/sync-accumulator'

import { isRecord } from '@/domain/json'
import { ADMIN_LEVEL } from '@/domain/roomManagement'

import { hasCreators } from './roomPermissions'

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

export interface OwnerSwitch {
  sender: string
  on: boolean
}

export function isSwitchedByOwner(
  owners: RoomOwners,
  switched: OwnerSwitch | undefined
): boolean {
  return switched?.on === true && isOwner(owners, switched.sender)
}
