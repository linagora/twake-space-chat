import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type CallMedia } from '@/application/ports/CallMedia'
import { type Calls } from '@/application/ports/Calls'
import { type MeetingActions } from '@/application/ports/MeetingActions'
import { type MeetActionError } from '@/domain/call'
import { type Result } from '@/domain/result'
import { type MeetFeatures } from '@/domain/twakeServices'

import { fetchServer } from './callFrameJoin'
import { type CallState, type Session } from './callState'

/** What Meet offers in the current call, and what the user turned on. */
export interface MeetView {
  canRecord: boolean
  canCaption: boolean
  canTranscribe: boolean
  canRaiseHand: boolean
  isCaptioning: boolean
  isRecording: boolean
  isTranscribing: boolean
}

export interface MeetDeps {
  state: CallState
  calls: Calls
  callMedia: CallMedia
  analytics: Analytics
  /** Absent without Meet behind the calls. */
  meetingActions?: MeetingActions
  features: MeetFeatures | null
}

type MeetResult = Result<MeetActionError>
type Run = (actions: MeetingActions, call: Session) => Promise<MeetResult>

const meetFailed = (): MeetResult => ({ ok: false, error: 'meet_failed' })

/**
 * In an encrypted call Meet never gets the media (D-c): only what does not
 * need it, the raised hand.
 */
export const meetView = (d: MeetDeps): MeetView | null => {
  const { session } = d.state
  if (!d.meetingActions || !d.features || !session) return null
  const { isEncrypted, isCaptioning } = session
  const running = d.callMedia.recordingMode()
  return {
    canRecord: d.features.recording && !isEncrypted,
    canCaption: d.features.subtitles && !isEncrypted,
    canTranscribe: d.features.transcription && !isEncrypted,
    canRaiseHand: true,
    isCaptioning,
    isRecording: running === 'screen_recording',
    isTranscribing: running === 'transcript'
  }
}

/** A new token of the call, for Meet; null when the call server gives none. */
const fetchCallToken = async (
  calls: Calls,
  roomId: string
): Promise<string | null> => {
  const server = await fetchServer(calls, roomId)
  return server.ok ? server.token : null
}

/** False when another call took over while the token was asked. */
const renewToken = async (
  d: MeetDeps,
  actions: MeetingActions,
  call: Session
): Promise<boolean> => {
  // The token of the call lives an hour (D160). ToM gives another one to
  // whoever is still in the room; one of another call of Meet (ToM made a
  // new room meanwhile) would act on a room nobody is in
  if (!actions.isExpired(call)) return true
  const token = await fetchCallToken(d.calls, call.roomId)
  if (d.state.session !== call) return false
  if (token && actions.isSameCall(call, { token })) call.token = token
  return true
}

/** An action of Meet on the current call, with its outcome tracked. */
const act = async (
  d: MeetDeps,
  action: 'recording' | 'subtitles' | 'transcription' | 'hand',
  run: Run
): Promise<MeetResult> => {
  const call = d.state.session
  const actions = d.meetingActions
  if (!actions || !call || !meetView(d)) return meetFailed()
  if (!(await renewToken(d, actions, call))) return meetFailed()
  const result = await run(actions, call)
  if (!result.ok) {
    d.analytics.track({
      name: 'call_meet_action_failed',
      roomId: call.roomId,
      action,
      errorCode: result.error
    })
  }
  d.state.notify()
  return result
}

/**
 * Meet runs one recording in a room, a recording or a transcript: the other
 * waits for it to end.
 */
const RECORDED = {
  recording: {
    other: 'transcript',
    event: 'call_recording_toggled',
    start: (a: MeetingActions, c: Session) => a.startRecording(c),
    stop: (a: MeetingActions, c: Session) => a.stopRecording(c)
  },
  transcription: {
    other: 'screen_recording',
    event: 'call_transcription_toggled',
    start: (a: MeetingActions, c: Session) => a.startTranscription(c),
    stop: (a: MeetingActions, c: Session) => a.stopTranscription(c)
  }
} as const

const toggleRecorded = (
  d: MeetDeps,
  kind: keyof typeof RECORDED,
  input: InputMethod
): Promise<MeetResult> =>
  act(d, kind, (actions, call) => {
    const spec = RECORDED[kind]
    const running = d.callMedia.recordingMode()
    if (running === spec.other) return Promise.resolve(meetFailed())
    const isOn = running === null
    d.analytics.track({
      name: spec.event,
      roomId: call.roomId,
      isOn,
      input
    })
    return isOn ? spec.start(actions, call) : spec.stop(actions, call)
  })

const toggleSubtitles = (
  d: MeetDeps,
  input: InputMethod
): Promise<MeetResult> =>
  act(d, 'subtitles', async (actions, call) => {
    if (call.isCaptioning || call.hasStartedSubtitles) {
      call.isCaptioning = !call.isCaptioning
      return { ok: true }
    }
    d.analytics.track({
      name: 'call_subtitles_started',
      roomId: call.roomId,
      input
    })
    const result = await actions.startSubtitles(call)
    if (result.ok) {
      call.hasStartedSubtitles = true
      call.isCaptioning = true
    }
    return result
  })

const toggleHand = (d: MeetDeps, input: InputMethod): Promise<MeetResult> =>
  act(d, 'hand', (actions, call) => {
    const isRaised = !d.callMedia
      .tiles()
      .some(tile => tile.isLocal && !tile.isScreen && tile.hasHandRaised)
    d.analytics.track({
      name: 'call_hand_toggled',
      roomId: call.roomId,
      isRaised,
      input
    })
    return actions.setHandRaised(call, isRaised)
  })

export interface MeetActions {
  meet: () => MeetView | null
  toggleRecording: (input: InputMethod) => Promise<MeetResult>
  toggleSubtitles: (input: InputMethod) => Promise<MeetResult>
  toggleTranscription: (input: InputMethod) => Promise<MeetResult>
  toggleHand: (input: InputMethod) => Promise<MeetResult>
}

export const makeMeetActions = (d: MeetDeps): MeetActions => ({
  meet: () => meetView(d),
  toggleRecording: (input: InputMethod) =>
    toggleRecorded(d, 'recording', input),
  toggleSubtitles: (input: InputMethod) => toggleSubtitles(d, input),
  toggleTranscription: (input: InputMethod) =>
    toggleRecorded(d, 'transcription', input),
  toggleHand: (input: InputMethod) => toggleHand(d, input)
})
