import { type MSC3575RoomData } from 'matrix-js-sdk/lib/sliding-sync'
import { type IStateEvent } from 'matrix-js-sdk/lib/sync-accumulator'

import { type RoomReadState } from '@/domain/readState'
import { computeRoomKind, VOICE_ROOM_TYPE, type Room } from '@/domain/room'

/** What the adapter remembers of a room between two sliding sync responses. */
export interface SlidingSyncRoomSnapshot {
  room: Room
  readState: RoomReadState
  /** For a space: the rooms its `m.space.child` events list. */
  childRoomIds: readonly string[]
  /** The spaces the room names as its parents (`m.space.parent`). */
  declaredParentIds?: readonly string[]
  defaultUserPowerLevel: number
  /** The name is the `m.room.name` of the room, not one made of its members. */
  hasName?: boolean
}

function nonEmpty(value: string | undefined): string | null {
  return value !== undefined && value !== '' ? value : null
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
  let isSpace = previous?.room.isSpace === true
  let isVoice = previous?.room.isVoice === true
  // Encryption cannot be turned off once on
  let isEncrypted = previous?.room.isEncrypted === true
  let postPowerLevel = previous?.room.postPowerLevel ?? 0
  let defaultUserPowerLevel = previous?.defaultUserPowerLevel ?? 0
  const childRoomIds = new Set(previous?.childRoomIds)
  const declaredParentIds = new Set(previous?.declaredParentIds)
  // The `m.room.name` of this response, empty when the name was removed
  let stateName: string | undefined

  for (const event of data.required_state ?? []) {
    const content: Record<string, unknown> = event.content
    if (event.type === 'm.room.create') {
      isSpace = content.type === 'm.space'
      isVoice = content.type === VOICE_ROOM_TYPE
    } else if (event.type === 'm.room.encryption') {
      isEncrypted = true
    } else if (event.type === 'm.room.power_levels') {
      postPowerLevel = getPostPowerLevel(content)
      defaultUserPowerLevel = getNumber(content, 'users_default')
    } else if (event.type === 'm.room.name') {
      stateName = typeof content.name === 'string' ? content.name : ''
    } else if (event.type === 'm.space.child') {
      // A child is removed by emptying the content of its event
      if (Array.isArray(content.via) && content.via.length > 0) {
        childRoomIds.add(event.state_key)
      } else {
        childRoomIds.delete(event.state_key)
      }
    } else if (event.type === 'm.space.parent') {
      if (Array.isArray(content.via) && content.via.length > 0) {
        declaredParentIds.add(event.state_key)
      } else {
        declaredParentIds.delete(event.state_key)
      }
    }
  }

  // A receipt on a thread reply only reads its thread: the main timeline
  // needs its own latest event
  const latestEvent = data.timeline?.findLast(
    event => !isStateEvent(event) && !isThreadReply(event)
  )
  const previousMain = previous?.readState.main
  // Synapse sends `heroes` without `name` when a member joins a named room
  // (the name did not change): the name the room has wins over its members
  const givenName =
    nonEmpty(data.name) ??
    (stateName !== undefined
      ? nonEmpty(stateName)
      : previous?.hasName === true
        ? previous.room.name
        : null)

  return {
    room: {
      id: roomId,
      // A room without a name: Synapse gives the members in `heroes`
      name:
        givenName ??
        nonEmpty(
          data.heroes?.map(hero => hero.displayname ?? hero.user_id).join(', ')
        ) ??
        previous?.room.name ??
        '',
      isSpace,
      ...(isVoice ? { isVoice } : {}),
      ...(isEncrypted ? { isEncrypted } : {}),
      kind: computeRoomKind({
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
      // Sliding sync carries no per-thread count: the repository fills
      // the threads from the client's own state (readThreadStates)
      threads: previous?.readState.threads ?? []
    },
    childRoomIds: [...childRoomIds],
    declaredParentIds: [...declaredParentIds],
    defaultUserPowerLevel,
    hasName: givenName !== null
  }
}

/**
 * Every space that lists the room as a child, and every space of the user
 * the room names as its parent: a room just made in a space names it before
 * the `m.space.child` of the space comes back, so it shows under the space
 * at once instead of at the top of the list first.
 *
 * ponytail: a named parent is trusted for the layout of the list; checking
 * that its author may add children to the space (spec) if rooms lie about it
 */
export function getParentSpaceIds(
  snapshots: ReadonlyMap<string, SlidingSyncRoomSnapshot>,
  roomId: string
): string[] {
  const listing = [...snapshots.values()]
    .filter(
      snapshot =>
        snapshot.room.isSpace && snapshot.childRoomIds.includes(roomId)
    )
    .map(snapshot => snapshot.room.id)
  const named = (snapshots.get(roomId)?.declaredParentIds ?? []).filter(
    id => snapshots.get(id)?.room.isSpace === true && !listing.includes(id)
  )
  return [...listing, ...named]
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
  return childRoomIds.flatMap(childRoomId => {
    const child = snapshots.get(childRoomId)
    if (!child) return []
    const parentSpaceIds = getParentSpaceIds(snapshots, childRoomId)
    return [{ ...child.room, parentSpaceIds }]
  })
}
