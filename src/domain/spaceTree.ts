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
export function arrangeRooms<T extends { room: Room; tag?: string | null }>(
  items: readonly T[],
  /** A search ignores pins (D238): its results keep the order of the list */
  pinnedFirst = true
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
      // Pinned channels first; the sort is stable, so the order of `items`
      // is kept inside each group
      children: (childrenOf.get(item.room.id) ?? [])
        .filter(child => !placed.has(child.room.id))
        .sort((a, b) =>
          pinnedFirst ? +(b.tag === 'favourite') - +(a.tag === 'favourite') : 0
        )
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

// The rooms of one list by id, built once per list: the callers ask for
// the parent of every room of the same list, which a search through the list
// made quadratic (16 ms for 2 000 rooms, 1.4 s for 30 000; 0.2 ms and 5 ms
// with it). Keyed by the array: a list is never changed in place, a new one
// comes with each update; the map goes with its list.
const roomsById = new WeakMap<
  readonly unknown[],
  ReadonlyMap<string, unknown>
>()

function byIdOf<T extends { room: Room }>(
  items: readonly T[]
): ReadonlyMap<string, T> {
  const known = roomsById.get(items) as ReadonlyMap<string, T> | undefined
  if (known) return known
  const built = new Map<string, T>()
  // The first of an id seen twice, as a search through the list would find
  for (const item of items)
    if (!built.has(item.room.id)) built.set(item.room.id, item)
  roomsById.set(items, built)
  return built
}

/** The first space of `items` that holds `item`, to tell two `General` apart. */
export function parentSpaceOf<T extends { room: Room }>(
  item: T,
  items: readonly T[]
): T | undefined {
  const byId = byIdOf(items)
  return item.room.parentSpaceIds
    .map(id => byId.get(id))
    .find(parent => parent?.room.isSpace === true)
}
