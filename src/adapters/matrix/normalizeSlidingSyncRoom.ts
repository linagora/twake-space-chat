import { THREAD_RELATION_TYPE } from 'matrix-js-sdk'
import { type MSC3575RoomData } from 'matrix-js-sdk/lib/sliding-sync'
import { type IStateEvent } from 'matrix-js-sdk/lib/sync-accumulator'

import { ASSISTANT_ID_PATTERN, BOT_ID_PATTERN } from '@/domain/botCommand'
import { isRecord } from '@/domain/json'
import { type RoomReadState } from '@/domain/readState'
import {
  computeRoomKind,
  GIFS_STATE_TYPE,
  SCRIBE_STATE_TYPE,
  PUBLIC_PAGE_STATE_TYPE,
  PAGE_ROOM_TYPE,
  VOICE_ROOM_TYPE,
  type Room
} from '@/domain/room'
import { stripBidi } from '@/domain/text'

import { BOT_COMMANDS_TYPES } from './botCommands'
import { readEventPowerLevel, readPowerLevel } from './powerLevels'
import { isOwner, readOwners, type RoomOwners } from './roomOwners'

/** What the adapter remembers of a room between two sliding sync responses. */
export interface SlidingSyncRoomSnapshot extends Partial<RoomOwners> {
  room: Room
  readState: RoomReadState
  /** For a space: the rooms its `m.space.child` events list. */
  childRoomIds: readonly string[]
  /** The spaces the room names as its parents (`m.space.parent`). */
  declaredParentIds?: readonly string[]
  /** The members that announce commands (MSC4332): bots, whatever their id. */
  botIds?: readonly string[]
  defaultUserPowerLevel: number
  /** The name is the `m.room.name` of the room, not one made of its members. */
  hasName?: boolean
  /** No one else is in or invited: in a direct room, the other left. */
  isEmpty?: boolean
}

function nonEmpty(value: string | undefined): string | null {
  return value !== undefined && value !== '' ? stripBidi(value) : null
}

function isStateEvent(event: object): event is IStateEvent {
  return 'state_key' in event
}

function isThreadReply(event: { content: Record<string, unknown> }): boolean {
  const relation = event.content['m.relates_to']
  return isRecord(relation) && relation.rel_type === THREAD_RELATION_TYPE.name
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
  let isPage = previous?.room.isPage === true
  let createdAt = previous?.room.createdAt
  // Encryption cannot be turned off once on
  let isEncrypted = previous?.room.isEncrypted === true
  let alias = previous?.room.alias
  let isWorldReadable = previous?.room.isWorldReadable === true
  let isOpenToAll = previous?.room.isOpenToAll === true
  let gifsOff = previous?.room.gifsOff === true
  let scribeOn = previous?.room.scribeOn === true
  let hasPublicPage = previous?.room.hasPublicPage === true
  let postPowerLevel = previous?.room.postPowerLevel ?? 0
  let defaultUserPowerLevel = previous?.defaultUserPowerLevel ?? 0
  const childRoomIds = new Set(previous?.childRoomIds)
  const declaredParentIds = new Set(previous?.declaredParentIds)
  const botIds = new Set(previous?.botIds)
  // The switches of the owner count from the owner alone (D215, D146)
  const owners = readOwners(data.required_state ?? [], previous)
  // The `m.room.name` of this response, empty when the name was removed
  let stateName: string | undefined

  for (const event of data.required_state ?? []) {
    const content: Record<string, unknown> = event.content
    if (event.type === 'm.room.create') {
      isSpace = content.type === 'm.space'
      isVoice = content.type === VOICE_ROOM_TYPE
      isPage = content.type === PAGE_ROOM_TYPE
      createdAt = event.origin_server_ts
    } else if (event.type === 'm.room.encryption') {
      isEncrypted = true
    } else if (event.type === 'm.room.history_visibility') {
      isWorldReadable = content.history_visibility === 'world_readable'
    } else if (event.type === 'm.room.join_rules') {
      isOpenToAll = content.join_rule === 'public'
    } else if (event.type === GIFS_STATE_TYPE) {
      gifsOff = content.enabled === false && isOwner(owners, event.sender)
    } else if (event.type === SCRIBE_STATE_TYPE) {
      scribeOn = content.enabled === true && isOwner(owners, event.sender)
    } else if (event.type === PUBLIC_PAGE_STATE_TYPE) {
      hasPublicPage = content.enabled === true
    } else if (event.type === 'm.room.canonical_alias') {
      alias =
        nonEmpty(
          typeof content.alias === 'string' ? content.alias : undefined
        ) ?? undefined
    } else if (event.type === 'm.room.power_levels') {
      postPowerLevel = readEventPowerLevel(content, 'm.room.message')
      defaultUserPowerLevel = readPowerLevel(content, 'users_default')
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
    } else if (BOT_COMMANDS_TYPES.includes(event.type)) {
      // A bot as isBotMember says: one that announces commands
      botIds.add(event.state_key)
    }
  }

  const latestEvent = latestMainEvent(data.timeline)
  const previousMain = previous?.readState.main
  const givenName = readGivenName(data.name, stateName, previous)
  // An assistant brought in is no one to name the room after (D132)
  const people = data.heroes?.filter(
    hero => !BOT_ID_PATTERN.test(hero.user_id) && !botIds.has(hero.user_id)
  )
  // Its mark: an assistant that joined, among people. Synapse lists the
  // joined members first, the user one of `joined_count`, then the invited
  // ones (those gone when no one else is in)
  const joinedHeroes =
    data.joined_count === undefined
      ? data.heroes
      : data.heroes?.slice(0, Math.max(0, data.joined_count - 1))
  // Only in a room without a name: Synapse sends the heroes of a named one
  // on a change of members, never when it first sends it. Members counted
  // without heroes: no one else is in, a mark kept would outlive its assistant
  const hasAssistant =
    givenName === null &&
    (data.heroes
      ? (people?.length ?? 0) > 0 &&
        (joinedHeroes ?? []).some(hero =>
          ASSISTANT_ID_PATTERN.test(hero.user_id)
        )
      : data.joined_count === undefined && previous?.room.hasAssistant === true)

  const isAlone =
    data.joined_count === undefined
      ? previous?.room.isAlone === true
      : data.joined_count <= 1

  const isEmpty =
    data.joined_count === undefined && data.invited_count === undefined
      ? previous?.isEmpty === true
      : isAlone && (data.invited_count ?? 0) === 0

  return {
    ...(isEmpty ? { isEmpty } : {}),
    room: {
      id: roomId,
      // A room without a name: Synapse gives the members in `heroes`
      name:
        givenName ??
        nonEmpty(
          (people?.length ? people : data.heroes)
            ?.map(hero => stripBidi(hero.displayname ?? hero.user_id))
            .join(', ')
        ) ??
        previous?.room.name ??
        '',
      isSpace,
      ...(alias ? { alias } : {}),
      ...(isVoice ? { isVoice } : {}),
      ...(isPage ? { isPage } : {}),
      ...(createdAt !== undefined ? { createdAt } : {}),
      ...(isEncrypted ? { isEncrypted } : {}),
      ...(isWorldReadable ? { isWorldReadable } : {}),
      ...(isOpenToAll ? { isOpenToAll } : {}),
      ...(isAlone ? { isAlone } : {}),
      ...(hasAssistant ? { hasAssistant } : {}),
      ...(gifsOff ? { gifsOff } : {}),
      ...(scribeOn ? { scribeOn } : {}),
      ...(hasPublicPage ? { hasPublicPage } : {}),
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
    botIds: [...botIds],
    ...owners,
    defaultUserPowerLevel,
    hasName: givenName !== null
  }
}

/**
 * A receipt on a thread reply only reads its thread: the main timeline needs
 * its own latest event.
 */
function latestMainEvent(
  timeline: Partial<MSC3575RoomData>['timeline']
): { event_id?: string } | undefined {
  return timeline?.findLast(
    event => !isStateEvent(event) && !isThreadReply(event)
  )
}

/**
 * The name the room is given, null when it has none. Synapse sends `heroes`
 * without `name` when a member joins a named room (the name did not change):
 * the name the room has wins over its members.
 */
function readGivenName(
  name: string | undefined,
  stateName: string | undefined,
  previous: SlidingSyncRoomSnapshot | undefined
): string | null {
  return (
    nonEmpty(name) ??
    (stateName !== undefined
      ? nonEmpty(stateName)
      : previous?.hasName === true
        ? previous.room.name
        : null)
  )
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
