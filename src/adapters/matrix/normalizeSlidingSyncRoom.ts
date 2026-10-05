import { type MSC3575RoomData } from 'matrix-js-sdk/lib/sliding-sync'
import { type IStateEvent } from 'matrix-js-sdk/lib/sync-accumulator'

import { type RoomReadState } from '@/domain/readState'
import { computeRoomKind, type Room } from '@/domain/room'

/** What the adapter remembers of a room between two sliding sync responses. */
export interface SlidingSyncRoomSnapshot {
  room: Room
  readState: RoomReadState
  /** For a space: the rooms its `m.space.child` events list. */
  childRoomIds: readonly string[]
  defaultUserPowerLevel: number
}

function isStateEvent(event: object): event is IStateEvent {
  return 'state_key' in event
}

function getNumber(content: Record<string, unknown>, key: string): number {
  const value = content[key]
  return typeof value === 'number' ? value : 0
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** Rooms restrict messages per event type or through the default level. */
function getPostPowerLevel(powerLevels: Record<string, unknown>): number {
  const messageLevel = isRecord(powerLevels.events)
    ? powerLevels.events['m.room.message']
    : undefined
  return typeof messageLevel === 'number'
    ? messageLevel
    : getNumber(powerLevels, 'events_default')
}

function isThreadReply(event: { content: Record<string, unknown> }): boolean {
  const relation = event.content['m.relates_to']
  return isRecord(relation) && relation.rel_type === 'm.thread'
}

/**
 * Maps the room of a Simplified Sliding Sync response (MSC4186) to the
 * domain. A response only carries what changed, so the result is the previous
 * snapshot updated with this response.
 */
export function normalizeSlidingSyncRoom(
  roomId: string,
  data: Partial<MSC3575RoomData>,
  previous?: SlidingSyncRoomSnapshot
): SlidingSyncRoomSnapshot {
  let isSpace = previous?.room.kind === 'space'
  let postPowerLevel = previous?.room.postPowerLevel ?? 0
  let defaultUserPowerLevel = previous?.defaultUserPowerLevel ?? 0
  const childRoomIds = new Set(previous?.childRoomIds)

  for (const event of data.required_state ?? []) {
    const content: Record<string, unknown> = event.content
    if (event.type === 'm.room.create') {
      isSpace = content.type === 'm.space'
    } else if (event.type === 'm.room.power_levels') {
      postPowerLevel = getPostPowerLevel(content)
      defaultUserPowerLevel = getNumber(content, 'users_default')
    } else if (event.type === 'm.space.child') {
      // A child is removed by emptying the content of its event
      if (Array.isArray(content.via) && content.via.length > 0) {
        childRoomIds.add(event.state_key)
      } else {
        childRoomIds.delete(event.state_key)
      }
    }
  }

  // A receipt on a thread reply only reads its thread: the main timeline
  // needs its own latest event
  const latestEvent = data.timeline?.findLast(
    event => !isStateEvent(event) && !isThreadReply(event)
  )
  const previousMain = previous?.readState.main

  return {
    room: {
      id: roomId,
      name: data.name ?? previous?.room.name ?? '',
      kind: computeRoomKind({
        isSpace,
        isDirect: data.is_dm ?? previous?.room.kind === 'direct',
        postPowerLevel,
        defaultUserPowerLevel
      }),
      postPowerLevel,
      // Filled by getSpaceRooms, which knows every space
      parentSpaceIds: []
    },
    readState: {
      roomId,
      main: {
        unreadCount: data.notification_count ?? previousMain?.unreadCount ?? 0,
        mentionCount: data.highlight_count ?? previousMain?.mentionCount ?? 0,
        latestEventId:
          latestEvent?.event_id ?? previousMain?.latestEventId ?? null
      },
      // ponytail: sliding sync carries no per-thread count, so threads stay
      // as they were (empty today). Thread read states have to be computed
      // from threaded read receipts before thread unreads can show.
      threads: previous?.readState.threads ?? []
    },
    childRoomIds: [...childRoomIds],
    defaultUserPowerLevel
  }
}

/**
 * The rooms listed by the `m.space.child` events of the space, each with
 * every space that lists it as a parent.
 */
export function getSpaceRooms(
  snapshots: ReadonlyMap<string, SlidingSyncRoomSnapshot>,
  spaceId: string
): Room[] {
  const childRoomIds = snapshots.get(spaceId)?.childRoomIds ?? []
  const spaces = [...snapshots.values()].filter(
    snapshot => snapshot.room.kind === 'space'
  )
  return childRoomIds.flatMap(childRoomId => {
    const child = snapshots.get(childRoomId)
    if (!child) return []
    const parentSpaceIds = spaces
      .filter(space => space.childRoomIds.includes(childRoomId))
      .map(space => space.room.id)
    return [{ ...child.room, parentSpaceIds }]
  })
}
