import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type CallMedia } from '@/application/ports/CallMedia'
import { type Calls } from '@/application/ports/Calls'
import {
  countCallPeople,
  type CallDeviceKind,
  type CallMediaKind
} from '@/domain/call'

import { type CallState, type CallView, type Session } from './callState'

export interface SessionDeps {
  calls: Calls
  callMedia: CallMedia
  analytics: Analytics
  state: CallState
}

/** Ends the session of this device, then tells the others. */
export const leaveCall = async (
  d: SessionDeps,
  input: InputMethod
): Promise<void> => {
  const { state } = d
  const roomId = state.session?.roomId
  if (!roomId) return
  const closeFrame = state.session?.closeFrame
  clearTimeout(state.session?.leaveTimer ?? undefined)
  state.session = null
  closeFrame?.()
  state.stopKeys?.()
  state.stopKeys = null
  d.analytics.track({ name: 'call_left', roomId, input })
  await d.callMedia.disconnect()
  await d.calls.saveLeave(roomId)
  state.notify()
}

export const toggleMedia = async (
  d: SessionDeps,
  kind: CallMediaKind,
  isOn: boolean,
  input: InputMethod
): Promise<boolean> => {
  const roomId = d.state.session?.roomId
  if (!roomId) return false
  d.analytics.track({ name: 'call_media_toggled', roomId, kind, isOn, input })
  if (kind === 'microphone') return d.callMedia.setMicrophone(isOn)
  if (kind === 'camera') return d.callMedia.setCamera(isOn)
  return d.callMedia.setScreenShare(isOn)
}

export const switchCallDevice = async (
  d: SessionDeps,
  kind: CallDeviceKind,
  deviceId: string,
  input: InputMethod
): Promise<boolean> => {
  const roomId = d.state.session?.roomId
  if (!roomId) return false
  d.analytics.track({ name: 'call_device_switched', roomId, kind, input })
  return d.callMedia.switchDevice(kind, deviceId)
}

/**
 * How long a direct call stays on with one person left before it ends. The
 * homeserver sends the delayed leave (MSC4140, 8 s) of a membership when one
 * restart is late, and the SDK joins again a few seconds later: the call
 * must outlast that blip.
 */
const LEAVE_GRACE_MS = 15_000

/** Leaves once the grace time is out, if the other is still gone. */
const leaveAfterGrace = (
  d: SessionDeps,
  current: Session,
  leave: () => Promise<void>
): void => {
  if (current.leaveTimer) return
  current.leaveTimer = setTimeout(() => {
    current.leaveTimer = null
    void (async () => {
      const members = await d.calls.fetchCallMembers(current.roomId)
      if (d.state.session !== current || countCallPeople(members) > 1) return
      await leave()
    })()
  }, LEAVE_GRACE_MS)
}

const settleDirect = async (
  d: SessionDeps,
  current: Session,
  leave: () => Promise<void>
): Promise<void> => {
  const members = await d.calls.fetchCallMembers(current.roomId)
  if (d.state.session !== current) return
  if (countCallPeople(members) > 1) {
    current.hasHadPeer = true
    clearTimeout(current.leaveTimer ?? undefined)
    current.leaveTimer = null
    return
  }
  if (current.hasHadPeer) {
    leaveAfterGrace(d, current, leave)
    return
  }
  // The other declined: nobody will come
  if (!(await d.calls.fetchIsRingDeclined(current.roomId))) return
  if (d.state.session !== current) return
  d.state.declinedCalls += 1
  return leave()
}

/**
 * In a direct call, the one who stays leaves too once the other left: it
 * ends, nobody rings (Bob, 2026-10-22). A group call goes on.
 */
export const watchDirectCall = (
  d: SessionDeps,
  leave: () => Promise<void>
): void => {
  d.calls.subscribe(() => {
    const current = d.state.session
    if (!current?.isDirect) return
    void settleDirect(d, current, leave)
  })
}

/** The room of the call the user is in, null when in none. */
export const currentRoomId = (state: CallState): string | null =>
  state.session?.roomId ?? null

export const fetchCallView = async (
  d: SessionDeps,
  roomId: string
): Promise<CallView> => {
  const members = await d.calls.fetchCallMembers(roomId)
  return {
    members,
    peopleCount: countCallPeople(members),
    isJoined: d.state.session?.roomId === roomId
  }
}

/** Records a loss of the media the user did not ask for, in a call only. */
export const watchMediaDisconnects = (d: SessionDeps): void => {
  d.callMedia.subscribeDisconnected(reason => {
    const roomId = d.state.session?.roomId
    if (roomId) d.analytics.track({ name: 'call_disconnected', roomId, reason })
  })
}
