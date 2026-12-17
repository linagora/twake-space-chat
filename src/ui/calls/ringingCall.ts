import { type CallControls, type CallView } from '@/application/useCases/calls'
import { type TellIncomingCall } from '@/application/useCases/notifications'
import { type CallRing } from '@/domain/call'
import { spaceOfRoom, type Room } from '@/domain/room'
import { type RoomMemberDetail } from '@/domain/roomManagement'

import { type Translate } from '../useI18n'

export interface Calls {
  ringing: readonly string[]
  active: readonly string[]
  rings: readonly CallRing[]
}

export const NO_CALLS: Calls = { ringing: [], active: [], rings: [] }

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

export interface RingState {
  asked: string | null
  answering: string | null
  declined: readonly string[]
  currentRoomId: string | null
}

export function stillRings(id: string, state: RingState): boolean {
  return (
    (id === state.asked ||
      id === state.answering ||
      !state.declined.includes(id)) &&
    id !== state.currentRoomId
  )
}

export function pickRing(
  ringing: readonly string[],
  state: RingState
): { roomId: string | undefined; isAskedRinging: boolean } {
  const { asked } = state
  const isAskedRinging =
    asked !== null && ringing.includes(asked) && stillRings(asked, state)
  return {
    roomId: isAskedRinging ? asked : ringing.find(id => stillRings(id, state)),
    isAskedRinging
  }
}

export interface Caller {
  callerId: string | undefined
  name: string | undefined
  avatarUrl: string | null
}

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

export interface RingDescription {
  name: string
  roomName: string
  inRoom: boolean
  body: string
  avatarUrl: string | null
}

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

export interface RingNotice {
  name: string
  body: string
  room: Room | undefined
  rings: readonly CallRing[]
}

export function callNotice(
  roomId: string,
  notice: RingNotice,
  isInCall: boolean,
  t: Translate
): Parameters<TellIncomingCall>[0] {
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
