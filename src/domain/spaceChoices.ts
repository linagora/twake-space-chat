import { type Room } from './room'
import { type RoomPermissions } from './roomManagement'

export interface SpaceChoice {
  room: Room
  depth: number
  isCurrent: boolean
}

export function buildSpaceChoices(
  rooms: readonly Room[],
  options: { roomId: string; canAddChildren: (spaceId: string) => boolean }
): SpaceChoice[] {
  const { roomId, canAddChildren } = options
  const spaces = rooms.filter(r => r.isSpace && r.id !== roomId)
  const current = new Set(rooms.find(r => r.id === roomId)?.parentSpaceIds)
  const walk = makeWalk(spaces, current, canAddChildren)
  const ids = new Set(spaces.map(s => s.id))

  for (const space of spaces) {
    if (!space.parentSpaceIds.some(id => ids.has(id))) walk.visit(space, 0)
  }
  for (const space of spaces) walk.visit(space, 0)
  return walk.choices
}

function makeWalk(
  spaces: readonly Room[],
  current: ReadonlySet<string>,
  canAddChildren: (spaceId: string) => boolean
): { visit: (space: Room, depth: number) => void; choices: SpaceChoice[] } {
  const seen = new Set<string>()
  const choices: SpaceChoice[] = []
  const visit = (space: Room, depth: number): void => {
    if (seen.has(space.id)) return
    seen.add(space.id)
    if (canAddChildren(space.id)) {
      choices.push({ room: space, depth, isCurrent: current.has(space.id) })
    }
    for (const child of childrenOf(spaces, space.id)) visit(child, depth + 1)
  }
  return { visit, choices }
}

function childrenOf(spaces: readonly Room[], parentId: string): Room[] {
  return spaces.filter(child => child.parentSpaceIds.includes(parentId))
}

export function canMoveToSpace(
  room: Pick<Room, 'kind' | 'isSpace'>,
  permissions: Pick<RoomPermissions, 'canEditSettings' | 'isManagedBySpace'>
): boolean {
  return (
    room.kind !== 'direct' &&
    !room.isSpace &&
    !permissions.isManagedBySpace &&
    permissions.canEditSettings
  )
}
