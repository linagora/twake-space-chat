import { type Room } from './room'

export interface SpaceNode<T extends { room: Room }> {
  item: T
  children: readonly SpaceNode<T>[]
}

export interface ArrangedRooms<T extends { room: Room }> {
  spaces: readonly SpaceNode<T>[]
  channels: readonly T[]
  directs: readonly T[]
}

export function arrangeRooms<T extends { room: Room; tag?: string | null }>(
  items: readonly T[],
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
  const placed = new Set<string>()
  const grow = (item: T): SpaceNode<T> => {
    placed.add(item.room.id)
    return {
      item,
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
  for (const item of items)
    if (!built.has(item.room.id)) built.set(item.room.id, item)
  roomsById.set(items, built)
  return built
}

export function parentSpaceOf<T extends { room: Room }>(
  item: T,
  items: readonly T[]
): T | undefined {
  const byId = byIdOf(items)
  return item.room.parentSpaceIds
    .map(id => byId.get(id))
    .find(parent => parent?.room.isSpace === true)
}
