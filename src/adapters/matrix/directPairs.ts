import {
  EventTimeline,
  EventType,
  KnownMembership,
  type MatrixClient,
  type Room
} from 'matrix-js-sdk'

import { isBotMember } from './botCommands'
import { directPeerGuess } from './roomFlags'

export function isPeerPresent(room: Room | null, userId: string): boolean {
  const other = room?.getMember(userId)?.membership
  return (
    other === KnownMembership.Join ||
    other === KnownMembership.Invite ||
    (other === undefined && (room?.getInvitedAndJoinedMemberCount() ?? 0) >= 2)
  )
}

export function spaceChildren(client: MatrixClient): Set<string> {
  return new Set(
    client
      .getRooms()
      .filter(room => room.isSpaceRoom())
      .flatMap(space =>
        (
          space
            .getLiveTimeline()
            .getState(EventTimeline.FORWARDS)
            ?.getStateEvents(EventType.SpaceChild) ?? []
        )
          .filter(link => Object.keys(link.getContent()).length > 0)
          .map(link => link.getStateKey() ?? '')
      )
  )
}

export function isUnnamedPairWith(
  room: Room,
  userId: string,
  quietIds: readonly string[]
): boolean {
  return (
    !quietIds.includes(userId) &&
    !isBotMember(room, userId) &&
    isPlainRoom(room) &&
    isMadeByOneOf(room, [userId, room.myUserId]) &&
    room.getInvitedAndJoinedMemberCount() === 2 &&
    directPeerGuess(room, room.myUserId) === userId
  )
}

function isMadeByOneOf(room: Room, people: string[]): boolean {
  const state = room.getLiveTimeline().getState(EventTimeline.FORWARDS)
  const sender = state?.getStateEvents(EventType.RoomCreate, '')?.getSender()
  const visibility: unknown = state
    ?.getStateEvents(EventType.RoomHistoryVisibility, '')
    ?.getContent().history_visibility
  return (
    !!sender &&
    people.includes(sender) &&
    (visibility === undefined || HISTORY_AMONG_MEMBERS.includes(visibility))
  )
}

const HISTORY_AMONG_MEMBERS: unknown[] = ['shared', 'invited', 'joined']

function isPlainRoom(room: Room): boolean {
  const state = room.getLiveTimeline().getState(EventTimeline.FORWARDS)
  const read = (type: string, key: string): unknown =>
    state?.getStateEvents(type, '')?.getContent()[key]
  return (
    PAIR_MARKS.every(([type, key]) => !read(type, key)) &&
    !state
      ?.getStateEvents(EventType.SpaceParent)
      .some(link => Object.keys(link.getContent()).length > 0) &&
    (read(EventType.RoomJoinRules, 'join_rule') ?? 'invite') === 'invite'
  )
}

const PAIR_MARKS = [
  [EventType.RoomCreate, 'type'],
  [EventType.RoomName, 'name'],
  [EventType.RoomTopic, 'topic'],
  [EventType.RoomAvatar, 'url']
] as const
