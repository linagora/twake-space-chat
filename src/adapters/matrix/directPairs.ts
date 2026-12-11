import {
  EventTimeline,
  EventType,
  KnownMembership,
  type MatrixClient,
  type Room
} from 'matrix-js-sdk'

import { isBotMember } from './botCommands'
import { directPeerGuess } from './roomFlags'

/** The other joined, is invited, or is not loaded yet in a room of two. */
export function isPeerPresent(room: Room | null, userId: string): boolean {
  const other = room?.getMember(userId)?.membership
  return (
    other === KnownMembership.Join ||
    other === KnownMembership.Invite ||
    (other === undefined && (room?.getInvitedAndJoinedMemberCount() ?? 0) >= 2)
  )
}

/**
 * The rooms a space of the user lists as its children: channels, even with
 * no `m.space.parent` of their own. A removed link has an empty content.
 */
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

/**
 * A room of the two of us, class B of D679: a conversation, not a group.
 * Never with a bot, the listener of the suggestions nor the side service (`quietIds`): they
 * are no person; their rooms count only as m.direct or an invitation names
 * them (D98). Made by one of the two, and its history kept among its members
 * (#1445): a third person's room, left behind, is never the conversation.
 */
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

/**
 * The sender of `m.room.create` is what the auth rules bind, in every room
 * version (`creator` of its content is gone from version 11), and the
 * history stays among the members: shared, invited or joined (none = shared).
 */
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

/**
 * No name, topic, avatar, space link nor type (space, voice room,
 * broadcast), and invite only: no join rule event is `invite` by the spec.
 */
function isPlainRoom(room: Room): boolean {
  const state = room.getLiveTimeline().getState(EventTimeline.FORWARDS)
  const read = (type: string, key: string): unknown =>
    state?.getStateEvents(type, '')?.getContent()[key]
  return (
    PAIR_MARKS.every(([type, key]) => !read(type, key)) &&
    // A removed link is an event with an empty content
    !state
      ?.getStateEvents(EventType.SpaceParent)
      .some(link => Object.keys(link.getContent()).length > 0) &&
    (read(EventType.RoomJoinRules, 'join_rule') ?? 'invite') === 'invite'
  )
}

/** What makes a room of two a group: its type, name, topic or avatar. */
const PAIR_MARKS = [
  [EventType.RoomCreate, 'type'],
  [EventType.RoomName, 'name'],
  [EventType.RoomTopic, 'topic'],
  [EventType.RoomAvatar, 'url']
] as const
