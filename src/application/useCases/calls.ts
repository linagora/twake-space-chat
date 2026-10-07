import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type CallMedia } from '@/application/ports/CallMedia'
import { type Calls } from '@/application/ports/Calls'
import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type MeetingActions } from '@/application/ports/MeetingActions'
import {
  countCallPeople,
  isRinging,
  type CallChoice,
  type CallError,
  type CallMember,
  type MeetActionError
} from '@/domain/call'
import { type Result } from '@/domain/result'
import { type MeetFeatures } from '@/domain/twakeServices'

export type CallMediaKind = 'microphone' | 'camera' | 'screen'

export interface CallView {
  members: readonly CallMember[]
  peopleCount: number
  /** The user is in this call, from this device. */
  isJoined: boolean
}

/** What Meet offers in the current call, and what the user turned on. */
export interface MeetView {
  canRecord: boolean
  canCaption: boolean
  canTranscribe: boolean
  canRaiseHand: boolean
  isCaptioning: boolean
  isTranscribing: boolean
}

export interface CallControls {
  /**
   * Joins the call of the room: the media first, then the announcement, so
   * that a failure never shows the user in a call they are not in.
   */
  join: (
    roomId: string,
    choice: CallChoice,
    isDirect: boolean,
    input: InputMethod
  ) => Promise<Result<CallError>>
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
  fetchCall: (roomId: string) => Promise<CallView>
  /** The direct conversations where someone calls the user. */
  fetchIncomingCalls: (ownUserId: string) => Promise<readonly string[]>
  /** The room of the call the user is in, null when in none. */
  currentRoomId: () => string | null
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
}

export function makeCallControls(deps: {
  calls: Calls
  callMedia: CallMedia
  chatRepository: ChatRepository
  analytics: Analytics
  /** Absent without Meet behind the calls. */
  meetingActions?: MeetingActions
  meetFeatures?: MeetFeatures | null
}): CallControls {
  const { calls, callMedia, chatRepository, analytics, meetingActions } = deps
  const features = deps.meetFeatures ?? null
  let current: string | null = null
  // The calls the user was in: one left while others stay does not ring
  // again; forgotten once it ends
  const attended = new Set<string>()
  /** The token of the current call: Meet knows the call by it. */
  let token: string | null = null
  let isEncrypted = false
  let isCaptioning = false
  let hasStartedSubtitles = false
  let isTranscribing = false
  let stopKeys: (() => void) | null = null
  const listeners = new Set<() => void>()
  const notify = (): void => {
    listeners.forEach(listener => {
      listener()
    })
  }

  const fail = (roomId: string, error: CallError): Result<CallError> => {
    analytics.track({ name: 'call_failed', roomId, errorCode: error })
    return { ok: false, error }
  }

  /**
   * In an encrypted call Meet never gets the media (D-c): only what does not
   * need it, the raised hand.
   */
  const meet = (): MeetView | null => {
    if (!meetingActions || !features || !current) return null
    return {
      canRecord: features.recording && !isEncrypted,
      canCaption: features.subtitles && !isEncrypted,
      canTranscribe: features.transcription && !isEncrypted,
      canRaiseHand: true,
      isCaptioning,
      isTranscribing
    }
  }

  /** An action of Meet on the current call, with its outcome tracked. */
  const act = async (
    action: 'recording' | 'subtitles' | 'transcription' | 'hand',
    run: (
      actions: MeetingActions,
      call: { token: string },
      roomId: string
    ) => Promise<Result<MeetActionError>>
  ): Promise<Result<MeetActionError>> => {
    const roomId = current
    if (!meetingActions || !roomId || !token || !meet()) {
      return { ok: false, error: 'meet_failed' }
    }
    const result = await run(meetingActions, { token }, roomId)
    if (!result.ok) {
      analytics.track({
        name: 'call_meet_action_failed',
        roomId,
        action,
        errorCode: result.error
      })
    }
    notify()
    return result
  }

  return {
    join: async (roomId, choice, isDirect, input) => {
      analytics.track({
        name: 'call_started',
        roomId,
        isVideo: choice.withCamera,
        input
      })
      if (current) await callMedia.disconnect()
      const focusUrl = await calls.fetchFocusUrl()
      if (!focusUrl) return fail(roomId, 'no_focus')
      const server = await calls.fetchCallServer(roomId, focusUrl)
      if (!server.ok) return fail(roomId, server.error)
      // A call going on keeps the choice of whoever started it
      const encrypted =
        (await calls.fetchCallEncryption(roomId)) ?? choice.isEncrypted
      // The keys first: the media is encrypted from its first frame
      stopKeys?.()
      stopKeys = encrypted
        ? calls.subscribeMediaKeys(roomId, (key, index, participantId) => {
            callMedia.setMediaKey(key, index, participantId)
          })
        : null
      const connected = await callMedia.connect(
        { ...server.server, isEncrypted: encrypted },
        choice
      )
      if (!connected.ok) return fail(roomId, connected.error)
      // Whoever starts the call rings everyone of the room (MSC4075): a
      // direct conversation as a group. The call server tells the others.
      // A voice room never rings: its call is always open (D61)
      const isVoice = (await chatRepository.fetchRoomList()).some(
        item => item.room.id === roomId && item.room.isVoice === true
      )
      const joined = await calls.saveJoin(roomId, focusUrl, {
        isVideo: choice.withCamera,
        isRinging: !isVoice,
        isEncrypted: encrypted
      })
      if (!joined.ok) {
        await callMedia.disconnect()
        return fail(roomId, joined.error)
      }
      current = roomId
      attended.add(roomId)
      token = server.server.token
      isEncrypted = encrypted
      isCaptioning = false
      hasStartedSubtitles = false
      isTranscribing = false
      analytics.track({ name: 'call_joined', roomId })
      notify()
      return { ok: true }
    },
    leave: async input => {
      const roomId = current
      if (!roomId) return
      current = null
      token = null
      stopKeys?.()
      stopKeys = null
      analytics.track({ name: 'call_left', roomId, input })
      await callMedia.disconnect()
      await calls.saveLeave(roomId)
      notify()
    },
    toggle: async (kind, isOn, input) => {
      const roomId = current
      if (!roomId) return false
      analytics.track({
        name: 'call_media_toggled',
        roomId,
        kind,
        isOn,
        input
      })
      if (kind === 'microphone') return callMedia.setMicrophone(isOn)
      if (kind === 'camera') return callMedia.setCamera(isOn)
      return callMedia.setScreenShare(isOn)
    },
    fetchCall: async roomId => {
      const members = await calls.fetchCallMembers(roomId)
      return {
        members,
        peopleCount: countCallPeople(members),
        isJoined: current === roomId
      }
    },
    fetchIncomingCalls: async ownUserId => {
      const roomIds = await calls.fetchActiveCallRoomIds()
      for (const roomId of attended) {
        if (!roomIds.includes(roomId)) attended.delete(roomId)
      }
      if (roomIds.length === 0) return []
      // A direct conversation rings as long as the other is in the call; a
      // group rings while the ring of whoever started the call lasts
      const directIds = new Set(
        (await chatRepository.fetchRoomList())
          .filter(item => item.room.kind === 'direct')
          .map(item => item.room.id)
      )
      const rungIds = new Set(await calls.fetchRingingRoomIds())
      const ringing = await Promise.all(
        roomIds.map(async roomId =>
          !attended.has(roomId) &&
          isRinging(
            await calls.fetchCallMembers(roomId),
            ownUserId,
            directIds.has(roomId) || rungIds.has(roomId),
            current === roomId
          )
            ? roomId
            : null
        )
      )
      return ringing.filter((roomId): roomId is string => roomId !== null)
    },
    currentRoomId: () => current,
    isEncrypted: () => current !== null && isEncrypted,
    meet,
    toggleRecording: input =>
      act('recording', (actions, call, roomId) => {
        const isOn = !callMedia.isRecording()
        analytics.track({ name: 'call_recording_toggled', roomId, isOn, input })
        return isOn ? actions.startRecording(call) : actions.stopRecording(call)
      }),
    toggleSubtitles: input =>
      act('subtitles', async (actions, call, roomId) => {
        if (isCaptioning || hasStartedSubtitles) {
          isCaptioning = !isCaptioning
          return { ok: true }
        }
        analytics.track({ name: 'call_subtitles_started', roomId, input })
        const result = await actions.startSubtitles(call)
        if (result.ok) {
          hasStartedSubtitles = true
          isCaptioning = true
        }
        return result
      }),
    toggleTranscription: input =>
      act('transcription', async (actions, call, roomId) => {
        const isOn = !isTranscribing
        analytics.track({
          name: 'call_transcription_toggled',
          roomId,
          isOn,
          input
        })
        const result = isOn
          ? await actions.startTranscription(call)
          : await actions.stopTranscription(call)
        if (result.ok) isTranscribing = isOn
        return result
      }),
    toggleHand: input =>
      act('hand', (actions, call, roomId) => {
        const isRaised = !callMedia
          .tiles()
          .some(tile => tile.isLocal && !tile.isScreen && tile.hasHandRaised)
        analytics.track({ name: 'call_hand_toggled', roomId, isRaised, input })
        return actions.setHandRaised(call, isRaised)
      }),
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
    subscribeMembers: listener => {
      listeners.add(listener)
      const stopCalls = calls.subscribe(listener)
      return () => {
        listeners.delete(listener)
        stopCalls()
      }
    }
  }
}
