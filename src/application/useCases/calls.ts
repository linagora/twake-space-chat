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
  /**
   * Joins the call of the room: the media first, then the announcement, so
   * that a failure never shows the user in a call they are not in.
   */
  join: (
    roomId: string,
    choice: CallChoice,
    isDirect: boolean,
    input: InputMethod,
    /**
     * The text of the message that opens the thread of the call, sent when
     * the user starts a call in a channel (D105).
     */
    threadRoot?: string,
    /**
     * Asked to be drawn by the page of Meet in a frame (D657): honoured only
     * with a frame, in a room that is neither encrypted nor a voice room.
     */
    inFrame?: boolean
  ) => Promise<CallJoinResult>
  leave: (input: InputMethod) => Promise<void>
  /**
   * False when the browser refused the change: a microphone or a camera it
   * could not open, a screen share cancelled.
   */
  toggle: (
    kind: CallMediaKind,
    isOn: boolean,
    input: InputMethod
  ) => Promise<boolean>
  /** False when the browser refused the device, or outside a call. */
  switchDevice: (
    kind: CallDeviceKind,
    deviceId: string,
    input: InputMethod
  ) => Promise<boolean>
  /**
   * The background of the camera, in a call or on the screen before it; kept
   * by the browser for the next calls. False when the browser refused it.
   */
  setBackgroundEffect: (
    effect: CallBackgroundEffect,
    input: InputMethod
  ) => Promise<boolean>
  fetchCall: (roomId: string) => Promise<CallView>
  /** The direct conversations where someone calls the user. */
  fetchIncomingCalls: (ownUserId: string) => Promise<readonly string[]>
  /** The rings of others that still last. */
  fetchRings: () => Promise<readonly CallRing[]>
  /** Declines the ring of the room: the one who rang is told. */
  decline: (roomId: string, input: InputMethod) => Promise<void>
  /** How many direct calls of this user the other declined so far. */
  declinedCalls: () => number
  /** The rooms where a call goes on, joined or not. */
  fetchActiveCalls: () => Promise<readonly string[]>
  /** The room of the call the user is in, null when in none. */
  currentRoomId: () => string | null
  /**
   * The call is drawn in a frame, not by the media of Chat: `opening` from the
   * moment the frame is asked for until the user is in it.
   */
  frameState: () => FrameState
  /** The room of the frame while it is `opening` or `in`, else null. */
  frameRoomId: () => string | null
  /** The media of the current call is encrypted end to end (D25). */
  isEncrypted: () => boolean
  /**
   * What Meet offers in the current call (D30): null without Meet; in an
   * encrypted call, whose media Meet cannot read (D-c), the hand only.
   */
  meet: () => MeetView | null
  /** Records the call, or stops: the state shown is the one the call server says. */
  toggleRecording: (input: InputMethod) => Promise<Result<MeetActionError>>
  /**
   * Shows the live captions, started on Meet the first time; hides them
   * again (Meet goes on captioning for the others).
   */
  toggleSubtitles: (input: InputMethod) => Promise<Result<MeetActionError>>
  toggleTranscription: (input: InputMethod) => Promise<Result<MeetActionError>>
  toggleHand: (input: InputMethod) => Promise<Result<MeetActionError>>
  media: CallMedia
  /** Every change: members, tracks, speakers, captions. */
  subscribe: (listener: () => void) => () => void
  /**
   * Who is in which call, and the own join and leave: what the lists of
   * calls depend on, without the many changes of the media.
   */
  subscribeMembers: (listener: () => void) => () => void
  /**
   * Told once for each try in the frame of Meet that fails (the screen that
   * asked is gone by then); never for a try someone ended, nor a native call.
   */
  subscribeFrameFailures: (listener: (error: CallError) => void) => () => void
}

export function makeCallControls(deps: {
  calls: Calls
  callMedia: CallMedia
  roomList: Pick<RoomList, 'fetchRoomList'>
  analytics: Analytics
  /** Absent without Meet behind the calls. */
  meetingActions?: MeetingActions
  meetFeatures?: MeetFeatures | null
  /** Absent where the call cannot be drawn in a frame. */
  callFrame?: CallFrame
  /** The Meet of the well-known (D30); absent or empty: no frame. */
  meetUrl?: string | null
  /** How long the frame has to say the user is in; 30 s when absent. */
  frameJoinTimeoutMs?: number
  /** `side_service.user_id` of the well-known: invited when a call starts. */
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
