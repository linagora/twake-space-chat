import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type CallFrame } from '@/application/ports/CallFrame'
import { type CallMedia } from '@/application/ports/CallMedia'
import { type Calls } from '@/application/ports/Calls'
import { type MeetingActions } from '@/application/ports/MeetingActions'
import { type RoomList } from '@/application/ports/RoomList'
import { type RoomManagement } from '@/application/ports/RoomManagement'
import {
  type CallChoice,
  type CallBackgroundEffect,
  type CallDeviceKind,
  type CallError,
  type CallJoinResult,
  type CallMediaKind,
  type CallRing,
  type MeetActionError
} from '@/domain/call'
import { type Result } from '@/domain/result'
import { type MeetFeatures } from '@/domain/twakeServices'

import { makeFrameFailures } from './callFrameFailures'
import { type FrameState, makeFrameJoin } from './callFrameJoin'
import { fetchIncomingCalls } from './callIncoming'
import { announceJoin, isVoiceRoom, joinNow } from './callJoin'
import { type MeetView, makeMeetActions } from './callMeet'
import {
  currentRoomId,
  fetchCallView,
  leaveCall,
  switchCallDevice,
  toggleMedia,
  watchDirectCall,
  watchMediaDisconnects
} from './callSession'
import { type CallState, type CallView } from './callState'

export type { CallView, MeetView }

export interface CallControls {
  join: (
    roomId: string,
    choice: CallChoice,
    isDirect: boolean,
    input: InputMethod,
    threadRoot?: string,
    inFrame?: boolean
  ) => Promise<CallJoinResult>
  leave: (input: InputMethod) => Promise<void>
  toggle: (
    kind: CallMediaKind,
    isOn: boolean,
    input: InputMethod
  ) => Promise<boolean>
  switchDevice: (
    kind: CallDeviceKind,
    deviceId: string,
    input: InputMethod
  ) => Promise<boolean>
  setBackgroundEffect: (
    effect: CallBackgroundEffect,
    input: InputMethod
  ) => Promise<boolean>
  fetchCall: (roomId: string) => Promise<CallView>
  fetchIncomingCalls: (ownUserId: string) => Promise<readonly string[]>
  fetchRings: () => Promise<readonly CallRing[]>
  decline: (roomId: string, input: InputMethod) => Promise<void>
  declinedCalls: () => number
  fetchActiveCalls: () => Promise<readonly string[]>
  currentRoomId: () => string | null
  frameState: () => FrameState
  frameRoomId: () => string | null
  isEncrypted: () => boolean
  meet: () => MeetView | null
  toggleRecording: (input: InputMethod) => Promise<Result<MeetActionError>>
  toggleSubtitles: (input: InputMethod) => Promise<Result<MeetActionError>>
  toggleTranscription: (input: InputMethod) => Promise<Result<MeetActionError>>
  toggleHand: (input: InputMethod) => Promise<Result<MeetActionError>>
  media: CallMedia
  subscribe: (listener: () => void) => () => void
  subscribeMembers: (listener: () => void) => () => void
  subscribeFrameFailures: (listener: (error: CallError) => void) => () => void
}

export function makeCallControls(deps: {
  calls: Calls
  callMedia: CallMedia
  roomList: Pick<RoomList, 'fetchRoomList'>
  analytics: Analytics
  meetingActions?: MeetingActions
  meetFeatures?: MeetFeatures | null
  callFrame?: CallFrame
  meetUrl?: string | null
  frameJoinTimeoutMs?: number
  sideServiceUserId?: string | null
  roomManagement?: Pick<RoomManagement, 'fetchMembers' | 'saveMemberInvite'>
}): CallControls {
  const { calls, callMedia, roomList, analytics } = deps
  const listeners = new Set<() => void>()
  const state: CallState = {
    session: null,
    attended: new Set(),
    stopKeys: null,
    declinedCalls: 0,
    notify: () => {
      listeners.forEach(listener => {
        listener()
      })
    }
  }
  const join = {
    calls,
    callMedia,
    roomList,
    analytics,
    state,
    sideServiceUserId: deps.sideServiceUserId,
    roomManagement: deps.roomManagement
  }
  const session = { calls, callMedia, analytics, state }
  const meetActions = makeMeetActions({
    ...session,
    meetingActions: deps.meetingActions,
    features: deps.meetFeatures ?? null
  })

  const fail = (
    roomId: string,
    error: CallError,
    status?: number
  ): CallJoinResult => {
    analytics.track({ name: 'call_failed', roomId, errorCode: error })
    return { ok: false, error, ...(status !== undefined && { status }) }
  }

  const frameFailures = makeFrameFailures()
  const frameJoin = makeFrameJoin({
    calls,
    getSession: () => state.session,
    notify: state.notify,
    fail: (roomId, error, status) => {
      frameFailures.emit(error)
      return fail(roomId, error, status)
    },
    announceJoin: call => announceJoin(join, call),
    nativeRooms: [
      id => calls.fetchCallEncryption(id),
      id => isVoiceRoom(join, id)
    ],
    leave: () => controls.leave('auto'),
    frame: deps.callFrame,
    meetUrl: deps.meetUrl ?? undefined,
    timeoutMs: deps.frameJoinTimeoutMs ?? 30_000
  })
  const joinDeps = { ...join, frameJoin, fail }

  const controls: CallControls = {
    join: (...args) =>
      args[5]
        ? frameJoin.dedupe(args[0], () => joinNow(joinDeps, args))
        : joinNow(joinDeps, args),
    leave: async input => {
      frameJoin.cancel()
      await leaveCall(session, input)
    },
    toggle: (kind, isOn, input) => toggleMedia(session, kind, isOn, input),
    switchDevice: (kind, deviceId, input) =>
      switchCallDevice(session, kind, deviceId, input),
    setBackgroundEffect: async (effect, input) => {
      const isKept = await callMedia.setBackgroundEffect(effect)
      if (isKept)
        analytics.track({ name: 'call_background_changed', effect, input })
      return isKept
    },
    fetchCall: roomId => fetchCallView(session, roomId),
    fetchIncomingCalls: ownUserId =>
      fetchIncomingCalls({ calls, roomList, state }, ownUserId),
    fetchRings: () => calls.fetchRings(),
    decline: (roomId, input) => {
      analytics.track({ name: 'call_declined', roomId, input })
      return calls.saveDecline(roomId)
    },
    declinedCalls: () => state.declinedCalls,
    fetchActiveCalls: () => calls.fetchActiveCallRoomIds(),
    currentRoomId: () => currentRoomId(state),
    frameState: frameJoin.state,
    frameRoomId: frameJoin.roomId,
    isEncrypted: () => state.session?.isEncrypted ?? false,
    ...meetActions,
    media: callMedia,
    subscribe: listener => {
      listeners.add(listener)
      const stopCalls = calls.subscribe(listener)
      const stopMedia = callMedia.subscribe(listener)
      return () => {
        listeners.delete(listener)
        stopCalls()
        stopMedia()
      }
    },
    subscribeFrameFailures: frameFailures.subscribe,
    subscribeMembers: listener => {
      listeners.add(listener)
      const stopCalls = calls.subscribe(listener)
      return () => {
        listeners.delete(listener)
        stopCalls()
      }
    }
  }
  watchDirectCall(session, () => controls.leave('auto'))
  watchMediaDisconnects(session)
  return controls
}
