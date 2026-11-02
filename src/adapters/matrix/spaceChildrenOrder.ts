/** What the spec accepts as an `order` of `m.space.child`. */
const VALID_ORDER = /^[\x20-\x7E]{1,50}$/

function compare<T extends string | number>(a: T, b: T): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/** The part of an entry of `/hierarchy` the order reads. */
interface HierarchyEntry {
  room_id: string
  children_state: readonly {
    state_key: string
    origin_server_ts: number
    content: { order?: unknown }
  }[]
}

/**
 * The children of a space in the order of the spec (« Ordering of children
 * within a space »): a valid `order` first, by code point; then the time of
 * their `m.space.child`; then the room id.
 */
export function orderSpaceChildren<T extends HierarchyEntry>(
  rooms: readonly T[],
  spaceId: string
): T[] {
  const relations = new Map(
    rooms
      .find(room => room.room_id === spaceId)
      ?.children_state.map(event => [event.state_key, event])
  )
  const orderOf = (roomId: string): string | null => {
    const order = relations.get(roomId)?.content.order
    return typeof order === 'string' && VALID_ORDER.test(order) ? order : null
  }
  const timeOf = (roomId: string): number =>
    relations.get(roomId)?.origin_server_ts ?? Number.MAX_SAFE_INTEGER
  return rooms
    .filter(room => room.room_id !== spaceId)
    .sort((a, b) => {
      const orderA = orderOf(a.room_id)
      const orderB = orderOf(b.room_id)
      if (orderA !== null && orderB === null) return -1
      if (orderA === null && orderB !== null) return 1
      return (
        compare(orderA ?? '', orderB ?? '') ||
        compare(timeOf(a.room_id), timeOf(b.room_id)) ||
        compare(a.room_id, b.room_id)
      )
    })
}
