import { type CallControls, type CallView } from '@/application/useCases/calls'
import { type TellIncomingCall } from '@/application/useCases/notifications'
import { type CallRing } from '@/domain/call'
import { spaceOfRoom, type Room } from '@/domain/room'
import { type RoomMemberDetail } from '@/domain/roomManagement'

import { type Translate } from '../useI18n'

/** The calls of an account, as `IncomingCallBanner` and `useIsRinging` read them. */
export interface Calls {
  ringing: readonly string[]
  active: readonly string[]
  rings: readonly CallRing[]
}

/** No call known: before the first read, or without calls. */
export const NO_CALLS: Calls = { ringing: [], active: [], rings: [] }

/**
 * Reads the rooms that ring the user, the calls going on and their rings.
 * The query function of the calls of `IncomingCallBanner` and `useIsRinging`.
 */
export const readCalls = async (
  controls: CallControls | null,
  userId: string
): Promise<Calls> =>
  controls
    ? {
        ringing: await controls.fetchIncomingCalls(userId),
        active: await controls.fetchActiveCalls(),
        rings: await controls.fetchRings()
      }
    : NO_CALLS

/** What decides whether a room still rings, on this page. */
export interface RingState {
  /** The room the user answered from a notification or another account. */
  asked: string | null
  /** The room this banner is answering. */
  answering: string | null
  declined: readonly string[]
  /** The room of the call the user is in, null when in none. */
  currentRoomId: string | null
}

/**
 * Whether the ring of a room is still for the user. Used by `pickRing` and
 * `useIsRinging`, so that the banner and the others agree.
 */
export function stillRings(id: string, state: RingState): boolean {
  // The call the user is in rings no more, before the sync says so. The one
  // being answered stays, marked declined only to quiet the other pages
  return (
    (id === state.asked ||
      id === state.answering ||
      !state.declined.includes(id)) &&
    id !== state.currentRoomId
  )
}

/**
 * The room whose ring `IncomingCallBanner` shows, if any, and whether it is
 * the one the user asked to answer.
 */
export function pickRing(
  ringing: readonly string[],
  state: RingState
): { roomId: string | undefined; isAskedRinging: boolean } {
  const { asked } = state
  // The one the user answered from its notification comes first: that click
  // holds over a mark left by a tab closed during the call
  const isAskedRinging =
    asked !== null && ringing.includes(asked) && stillRings(asked, state)
  return {
    roomId: isAskedRinging ? asked : ringing.find(id => stillRings(id, state)),
    isAskedRinging
  }
}

/** Who calls in a group: the first other one in the call. */
export interface Caller {
  callerId: string | undefined
  /** The name the room gives them, when they are a member. */
  name: string | undefined
  avatarUrl: string | null
}

/** The caller of a group call. Used by `IncomingCallBanner`. */
export function findCaller(
  call: CallView | undefined,
  members: readonly RoomMemberDetail[],
  userId: string
): Caller {
  const callerId = call?.members.find(
    member => member.userId !== userId
  )?.userId
  const member = members.find(entry => entry.userId === callerId)
  return { callerId, name: member?.name, avatarUrl: member?.avatarUrl ?? null }
}

/** What the ring says: who calls and, for a group, where. */
export interface RingDescription {
  name: string
  roomName: string
  /** A group: « … in General » (D134). */
  inRoom: boolean
  /** The line under the name, also the body of the notification. */
  body: string
  avatarUrl: string | null
}

/**
 * The words of a ring: the room for a direct call, the caller and the room
 * for a group (D134). Used by `IncomingCallBanner`.
 */
export function describeRing(
  room: Room | undefined,
  isGroup: boolean,
  caller: Caller,
  t: Translate
): RingDescription {
  const roomName = room?.name ?? ''
  const name = isGroup ? (caller.name ?? caller.callerId ?? roomName) : roomName
  const inRoom = isGroup && name !== roomName
  return {
    name,
    roomName,
    inRoom,
    body: inRoom
      ? t('call.isCallingIn', { room: roomName })
      : t('call.isCalling'),
    avatarUrl: caller.avatarUrl
  }
}

/** What the notification of a ring shows, read when it is told. */
export interface RingNotice {
  name: string
  body: string
  room: Room | undefined
  rings: readonly CallRing[]
}

/**
 * The notification of the system of a ring (D106). Used by the notification
 * Effect of `IncomingCallBanner`.
 */
export function callNotice(
  roomId: string,
  notice: RingNotice,
  isInCall: boolean,
  t: Translate
): Parameters<TellIncomingCall>[0] {
  // Its space, which Twake Space opens on a click on the notification
  const spaceId = notice.room ? spaceOfRoom(notice.room) : undefined
  const ring = notice.rings.find(entry => entry.roomId === roomId)
  return {
    roomId,
    ...(spaceId === undefined ? {} : { spaceId }),
    title: notice.name || t('app.title'),
    body: notice.body,
    answerLabel: t('call.joinTitle'),
    declineLabel: t('call.decline'),
    ...(ring === undefined
      ? {}
      : { ring: { eventId: ring.eventId, until: ring.until } }),
    isOnScreen: document.visibilityState === 'visible' && document.hasFocus(),
    isInCall
  }
}
