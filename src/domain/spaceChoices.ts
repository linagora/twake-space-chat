import { type Room } from './room'
import { type RoomPermissions } from './roomManagement'

export interface SpaceChoice {
  room: Room
  /** 0 for a top-level space, one more for each space it sits in. */
  depth: number
  /** The room is in this space already. */
  isCurrent: boolean
}

/**
 * « Move to a Space »: the spaces and sub-spaces (a tree read from
 * `parentSpaceIds`, depth first, in list order) where the user may add
 * children. A space the user may not add to is left out, its sub-spaces keep
 * their depth.
 */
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
  // Spaces that hold each other have no top: start at the first of them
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

/** A group or channel the user may edit; not a direct chat, Broadcast page (D90), space or room managed by Twake Space. */
export function canMoveToSpace(
  room: Pick<Room, 'kind' | 'isPage' | 'isSpace'>,
  permissions: Pick<RoomPermissions, 'canEditSettings' | 'isManagedBySpace'>
): boolean {
  return (
    room.kind !== 'direct' &&
    !room.isPage &&
    !room.isSpace &&
    !permissions.isManagedBySpace &&
    permissions.canEditSettings
  )
}
