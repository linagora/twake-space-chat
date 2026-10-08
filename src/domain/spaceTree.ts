import { type Room } from './room'

/** A space of the list with what it holds: its channels and sub-spaces. */
export interface SpaceNode<T extends { room: Room }> {
  item: T
  children: readonly SpaceNode<T>[]
}

export interface ArrangedRooms<T extends { room: Room }> {
  /** The spaces that are in no other space the user is in, each with its tree. */
  spaces: readonly SpaceNode<T>[]
  /** Group rooms that are in no space the user is in. */
  channels: readonly T[]
  directs: readonly T[]
}

/**
 * The room list as Twake Space shows it: each channel and sub-space under
 * its space (D2b), what has no space of the user's on its own. A room in
 * two spaces goes under the first one listed; the order of `items` is kept
 * at every level.
 */
export function arrangeRooms<T extends { room: Room }>(
  items: readonly T[]
): ArrangedRooms<T> {
  const byId = new Map(items.map(item => [item.room.id, item]))
  const parentOf = (item: T): string | null =>
    item.room.parentSpaceIds.find(
      id => id !== item.room.id && byId.get(id)?.room.isSpace === true
    ) ?? null
  const childrenOf = new Map<string, T[]>()
  for (const item of items) {
    const parent = item.room.kind === 'direct' ? null : parentOf(item)
    if (parent)
      childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), item])
  }
  // A space listed in its own descendants (a loop) is shown once
  const placed = new Set<string>()
  const grow = (item: T): SpaceNode<T> => {
    placed.add(item.room.id)
    return {
      item,
      children: (childrenOf.get(item.room.id) ?? [])
        .filter(child => !placed.has(child.room.id))
        .map(grow)
    }
  }
  const isTop = (item: T): boolean =>
    item.room.kind !== 'direct' && parentOf(item) === null
  const spaces = items
    .filter(item => item.room.isSpace && isTop(item))
    .map(grow)
  // Spaces that only hold each other: start from one of them
  for (const item of items) {
    if (item.room.isSpace && !placed.has(item.room.id) && !isTop(item)) {
      const parent = parentOf(item)
      if (parent && !placed.has(parent)) spaces.push(grow(item))
    }
  }
  return {
    spaces,
    channels: items.filter(item => !item.room.isSpace && isTop(item)),
    directs: items.filter(item => item.room.kind === 'direct')
  }
}

/**
 * Whether a row stays in the tree of its space (D2b): what has no tag, every
 * space (its channels must not be orphaned) and a favourite that lives in
 * one. A low priority channel leaves the tree.
 */
export function staysInTree(item: {
  room: Room
  tag?: string | null
}): boolean {
  return (
    !item.tag ||
    item.room.isSpace ||
    (item.tag === 'favourite' && item.room.parentSpaceIds.length > 0)
  )
}

/** The first space of `items` that holds `item`, to tell two `General` apart. */
export function parentSpaceOf<T extends { room: Room }>(
  item: T,
  items: readonly T[]
): T | undefined {
  return item.room.parentSpaceIds
    .map(id => items.find(other => other.room.id === id))
    .find(parent => parent?.room.isSpace === true)
}
