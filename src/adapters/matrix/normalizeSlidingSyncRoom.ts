import { type MSC3575RoomData } from 'matrix-js-sdk/lib/sliding-sync'

import { ASSISTANT_ID_PATTERN, BOT_ID_PATTERN } from '@/domain/botCommand'
import { type RoomReadState } from '@/domain/readState'
import {
  computeRoomKind,
  GIFS_STATE_TYPE,
  SCRIBE_STATE_TYPE,
  PUBLIC_PAGE_STATE_TYPE,
  FORUM_ROOM_TYPE,
  PAGE_ROOM_TYPE,
  NOTES_ROOM_TYPE,
  VOICE_ROOM_TYPE,
  type Room
} from '@/domain/room'
import { stripBidi } from '@/domain/text'

import { BOT_COMMANDS_TYPES } from './botCommands'
import { latestMainEvent } from './latestMainEvent'
import {
  membersMayAddChannels,
  readEventPowerLevel,
  readPowerLevel
} from './powerLevels'
import {
  isSwitchedByOwner,
  readOwners,
  type OwnerSwitch,
  type RoomOwners
} from './roomOwners'

export interface SlidingSyncRoomSnapshot extends Partial<RoomOwners> {
  scribe?: OwnerSwitch
  gifs?: OwnerSwitch
  room: Room
  readState: RoomReadState
  childRoomIds: readonly string[]
  declaredParentIds?: readonly string[]
  botIds?: readonly string[]
  defaultUserPowerLevel: number
  hasName?: boolean
  isEmpty?: boolean
}

function nonEmpty(value: string | undefined): string | null {
  return value !== undefined && value !== '' ? stripBidi(value) : null
}

export function normalizeSlidingSyncRoom(
  roomId: string,
  data: Partial<MSC3575RoomData>,
  previous?: SlidingSyncRoomSnapshot
): SlidingSyncRoomSnapshot {
  let isSpace = previous?.room.isSpace === true
  let isVoice = previous?.room.isVoice === true
  let isNotes = previous?.room.isNotes === true
  let isPage = previous?.room.isPage === true
  let isForum = previous?.room.isForum === true
  let createdAt = previous?.room.createdAt
  let isEncrypted = previous?.room.isEncrypted === true
  let alias = previous?.room.alias
  let isWorldReadable = previous?.room.isWorldReadable === true
  let isOpenToAll = previous?.room.isOpenToAll === true
  let gifs = previous?.gifs
  let scribe = previous?.scribe
  let hasPublicPage = previous?.room.hasPublicPage === true
  let postPowerLevel = previous?.room.postPowerLevel ?? 0
  let defaultUserPowerLevel = previous?.defaultUserPowerLevel ?? 0
  let membersAdd = previous?.room.membersAddChannels === true
  const childRoomIds = new Set(previous?.childRoomIds)
  const declaredParentIds = new Set(previous?.declaredParentIds)
  const botIds = new Set(previous?.botIds)
  const owners = readOwners(data.required_state ?? [], previous)
  let stateName: string | undefined

  for (const event of data.required_state ?? []) {
    const content: Record<string, unknown> = event.content
    if (event.type === 'm.room.create') {
      isSpace = content.type === 'm.space'
      isVoice = content.type === VOICE_ROOM_TYPE
      isNotes = content.type === NOTES_ROOM_TYPE
      isPage = content.type === PAGE_ROOM_TYPE
      isForum = content.type === FORUM_ROOM_TYPE
      createdAt = event.origin_server_ts
    } else if (event.type === 'm.room.encryption') {
      isEncrypted = true
    } else if (event.type === 'm.room.history_visibility') {
      isWorldReadable = content.history_visibility === 'world_readable'
    } else if (event.type === 'm.room.join_rules') {
      isOpenToAll = content.join_rule === 'public'
    } else if (event.type === GIFS_STATE_TYPE) {
      gifs = { sender: event.sender, on: content.enabled === false }
    } else if (event.type === SCRIBE_STATE_TYPE) {
      scribe = { sender: event.sender, on: content.enabled === true }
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
      membersAdd = membersMayAddChannels(content)
    } else if (event.type === 'm.room.name') {
      stateName = typeof content.name === 'string' ? content.name : ''
    } else if (event.type === 'm.space.child') {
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
      botIds.add(event.state_key)
    }
  }

  const gifsOff = isSwitchedByOwner(owners, gifs)
  const scribeOn = isSwitchedByOwner(owners, scribe)
  const latestEvent = latestMainEvent(data.timeline)
  const previousMain = previous?.readState.main
  const givenName = readGivenName(data.name, stateName, previous)
  const people = data.heroes?.filter(
    hero => !BOT_ID_PATTERN.test(hero.user_id) && !botIds.has(hero.user_id)
  )
  const joinedHeroes =
    data.joined_count === undefined
      ? data.heroes
      : data.heroes?.slice(0, Math.max(0, data.joined_count - 1))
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
      ...(isNotes ? { isNotes } : {}),
      ...(isPage ? { isPage } : {}),
      ...(isForum ? { isForum } : {}),
      ...(createdAt !== undefined ? { createdAt } : {}),
      // The state comes whole with m.room.create: before it, a room without
      // m.room.encryption may still be encrypted, and is not called clear
      ...(isEncrypted || createdAt !== undefined ? { isEncrypted } : {}),
      ...(isWorldReadable ? { isWorldReadable } : {}),
      ...(isOpenToAll ? { isOpenToAll } : {}),
      ...(isAlone ? { isAlone } : {}),
      ...(hasAssistant ? { hasAssistant } : {}),
      ...(gifsOff ? { gifsOff } : {}),
      ...(scribeOn ? { scribeOn } : {}),
      ...(hasPublicPage ? { hasPublicPage } : {}),
      ...(isSpace && membersAdd ? { membersAddChannels: true } : {}),
      kind: computeRoomKind({
        isDirect: data.is_dm ?? previous?.room.kind === 'direct',
        postPowerLevel,
        defaultUserPowerLevel
      }),
      postPowerLevel,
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
      threads: previous?.readState.threads ?? []
    },
    childRoomIds: [...childRoomIds],
    declaredParentIds: [...declaredParentIds],
    botIds: [...botIds],
    ...owners,
    ...(gifs ? { gifs } : {}),
    ...(scribe ? { scribe } : {}),
    defaultUserPowerLevel,
    hasName: givenName !== null
  }
}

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

export function indexParentSpaces(
  snapshots: ReadonlyMap<string, SlidingSyncRoomSnapshot>
): (roomId: string) => string[] {
  const listing = new Map<string, string[]>()
  for (const { room, childRoomIds } of snapshots.values()) {
    if (!room.isSpace) continue
    for (const childId of childRoomIds)
      listing.set(childId, [...(listing.get(childId) ?? []), room.id])
  }
  return roomId => {
    const listed = listing.get(roomId) ?? []
    const named = (snapshots.get(roomId)?.declaredParentIds ?? []).filter(
      id => snapshots.get(id)?.room.isSpace === true && !listed.includes(id)
    )
    return [...listed, ...named]
  }
}

export const getParentSpaceIds = (
  snapshots: ReadonlyMap<string, SlidingSyncRoomSnapshot>,
  roomId: string
): string[] => indexParentSpaces(snapshots)(roomId)

export function getSpaceRooms(
  snapshots: ReadonlyMap<string, SlidingSyncRoomSnapshot>,
  spaceId: string
): Room[] {
  const childRoomIds = snapshots.get(spaceId)?.childRoomIds ?? []
  const parentsOf = indexParentSpaces(snapshots)
  return childRoomIds.flatMap(childRoomId => {
    const child = snapshots.get(childRoomId)
    if (!child) return []
    return [{ ...child.room, parentSpaceIds: parentsOf(childRoomId) }]
  })
}
