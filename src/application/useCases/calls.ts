import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type CallFrame } from '@/application/ports/CallFrame'
import { type CallMedia } from '@/application/ports/CallMedia'
import { type Calls } from '@/application/ports/Calls'
import { type MeetingActions } from '@/application/ports/MeetingActions'
import { type RoomList } from '@/application/ports/RoomList'
import {
  countCallPeople,
  isRinging,
  ringAsks,
  type CallChoice,
  type CallDeviceKind,
  type CallError,
  type CallMediaKind,
  type CallMember,
  type CallRing,
  type MeetActionError
} from '@/domain/call'
import { type Result } from '@/domain/result'
import { type MeetFeatures } from '@/domain/twakeServices'

import { makeFrameFailures } from './callFrameFailures'
import { type FrameState, fetchServer, makeFrameJoin } from './callFrameJoin'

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
  isRecording: boolean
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
  /** False when the browser refused the device, or outside a call. */
  switchDevice: (
    kind: CallDeviceKind,
    deviceId: string,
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
}): CallControls {
  const { calls, callMedia, roomList, analytics, meetingActions } = deps
  const features = deps.meetFeatures ?? null
  /** The call the user is in, from this device; null when in none. */
  let session: {
    roomId: string
    /** Meet knows the call by it. */
    token: string
    isEncrypted: boolean
    isCaptioning: boolean
    hasStartedSubtitles: boolean
    isDirect: boolean
    /** Someone else was in the call: leaving it then ends a direct call. */
    hasHadPeer: boolean
    /** Closes the frame of the call; null for a call of the media of Chat. */
    closeFrame: (() => void) | null
  } | null = null
  // The calls the user was in: one left while others stay does not ring
  // again; forgotten once it ends
  const attended = new Set<string>()
  // Set while joining, before there is a session: the keys come first
  let stopKeys: (() => void) | null = null
  let declinedCalls = 0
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
    if (!meetingActions || !features || !session) return null
    const { isEncrypted, isCaptioning } = session
    const running = callMedia.recordingMode()
    return {
      canRecord: features.recording && !isEncrypted,
      canCaption: features.subtitles && !isEncrypted,
      canTranscribe: features.transcription && !isEncrypted,
      canRaiseHand: true,
      isCaptioning,
      isRecording: running === 'screen_recording',
      isTranscribing: running === 'transcript'
    }
  }

  /** A new token of the call, for Meet; null when the call server gives none. */
  const fetchCallToken = async (roomId: string): Promise<string | null> => {
    const server = await fetchServer(calls, roomId)
    return server.ok ? server.token : null
  }

  /** An action of Meet on the current call, with its outcome tracked. */
  const act = async (
    action: 'recording' | 'subtitles' | 'transcription' | 'hand',
    run: (
      actions: MeetingActions,
      call: NonNullable<typeof session>
    ) => Promise<Result<MeetActionError>>
  ): Promise<Result<MeetActionError>> => {
    const call = session
    if (!meetingActions || !call || !meet()) {
      return { ok: false, error: 'meet_failed' }
    }
    const { roomId } = call
    // The token of the call lives an hour (D160). ToM gives another one to
    // whoever is still in the room; one of another call of Meet (ToM made a
    // new room meanwhile) would act on a room nobody is in
    if (meetingActions.isExpired(call)) {
      const token = await fetchCallToken(roomId)
      if (session !== call) return { ok: false, error: 'meet_failed' }
      if (token && meetingActions.isSameCall(call, { token })) {
        call.token = token
      }
    }
    const result = await run(meetingActions, call)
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

  /**
   * The media of the call, connected before the user is announced (D25): the
   * call server, the encryption of a call going on, the keys, then LiveKit.
   */
  const connectMedia = async (
    roomId: string,
    choice: CallChoice
  ): Promise<
    | { ok: true; focusUrl: string; token: string; encrypted: boolean }
    | { ok: false; error: CallError }
  > => {
    const focusUrl = await calls.fetchFocusUrl()
    if (!focusUrl) return { ok: false, error: 'no_focus' }
    const server = await calls.fetchCallServer(roomId, focusUrl)
    if (!server.ok) return { ok: false, error: server.error }
    // The room decides (D430)
    const encrypted = await calls.fetchCallEncryption(roomId)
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
    if (!connected.ok) return { ok: false, error: connected.error }
    return { ok: true, focusUrl, token: server.server.token, encrypted }
  }

  const isVoiceRoom = async (roomId: string): Promise<boolean> =>
    (await roomList.fetchRoomList()).some(
      item => item.room.id === roomId && item.room.isVoice === true
    )

  /**
   * Announces the user in the call, native or in a frame, and starts the
   * session. A voice room never rings: its call is always open (D61). The
   * chat of a call in a channel goes to a thread of its own (D105); a call
   * that does not start never opens one.
   */
  const announceJoin = async (call: {
    roomId: string
    focusUrl: string
    token: string
    choice: CallChoice
    isDirect: boolean
    encrypted: boolean
    threadRoot?: string
    closeFrame: (() => void) | null
    /** A newer join took over while announcing: undo this one alone. */
    isCancelled?: () => boolean
    isStale?: () => boolean
  }): Promise<Result<CallError>> => {
    const { roomId, choice, isDirect, encrypted, threadRoot } = call
    const isVoice = await isVoiceRoom(roomId)
    const isStarting = (await calls.fetchCallMembers(roomId)).length === 0
    if (call.isStale?.()) return { ok: false, error: 'frame_failed' }
    const joined = await calls.saveJoin(roomId, call.focusUrl, {
      isVideo: choice.withCamera,
      isRinging: !isVoice,
      isEncrypted: encrypted
    })
    if (!joined.ok) return joined
    if (call.isCancelled?.()) {
      // Not the call on screen any more: its session, media and keys stand
      call.closeFrame?.()
      await calls.saveLeave(roomId)
      return { ok: false, error: 'frame_failed' }
    }
    if (threadRoot && isStarting && !isDirect && !isVoice) {
      await calls.saveCallThreadRoot(roomId, threadRoot).catch(() => undefined)
    }
    session = {
      roomId,
      token: call.token,
      isEncrypted: encrypted,
      isCaptioning: false,
      hasStartedSubtitles: false,
      isDirect,
      hasHadPeer: false,
      closeFrame: call.closeFrame
    }
    attended.add(roomId)
    analytics.track({ name: 'call_joined', roomId })
    notify()
    return { ok: true }
  }

  const frameFailures = makeFrameFailures()
  const frameJoin = makeFrameJoin({
    calls,
    getSession: () => session,
    notify,
    fail: (roomId, error) => {
      frameFailures.emit(error)
      return fail(roomId, error)
    },
    announceJoin,
    nativeRooms: [id => calls.fetchCallEncryption(id), isVoiceRoom],
    leave: () => controls.leave('auto'),
    frame: deps.callFrame,
    meetUrl: deps.meetUrl ?? undefined,
    timeoutMs: deps.frameJoinTimeoutMs ?? 30_000
  })

  const joinNow: CallControls['join'] = async (...args) => {
    const [roomId, choice, isDirect, input, threadRoot, inFrame] = args
    analytics.track({
      name: 'call_started',
      roomId,
      isVideo: choice.withCamera,
      input
    })
    // Held by another tab of this device: joining here would drop it
    if (session?.roomId !== roomId && (await calls.fetchIsJoined(roomId))) {
      return fail(roomId, 'joined_elsewhere')
    }
    frameJoin.cancel(roomId)
    if (session) {
      session.closeFrame?.()
      await callMedia.disconnect()
    }
    if (inFrame) {
      const framed = await frameJoin.tryJoin(args)
      if (framed) return framed
    }
    const media = await connectMedia(roomId, choice)
    if (!media.ok) return fail(roomId, media.error)
    // Whoever starts the call rings everyone of the room (MSC4075): a
    // direct conversation as a group. The call server tells the others.
    const joined = await announceJoin({
      roomId,
      focusUrl: media.focusUrl,
      token: media.token,
      choice,
      isDirect,
      encrypted: media.encrypted,
      threadRoot,
      closeFrame: null
    })
    if (!joined.ok) {
      await callMedia.disconnect()
      return fail(roomId, joined.error)
    }
    return joined
  }

  const controls: CallControls = {
    join: (...args) =>
      args[5]
        ? frameJoin.dedupe(args[0], () => joinNow(...args))
        : joinNow(...args),
    leave: async input => {
      frameJoin.cancel()
      const roomId = session?.roomId
      if (!roomId) return
      const closeFrame = session?.closeFrame
      session = null
      closeFrame?.()
      stopKeys?.()
      stopKeys = null
      analytics.track({ name: 'call_left', roomId, input })
      await callMedia.disconnect()
      await calls.saveLeave(roomId)
      notify()
    },
    toggle: async (kind, isOn, input) => {
      const roomId = session?.roomId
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
    switchDevice: async (kind, deviceId, input) => {
      const roomId = session?.roomId
      if (!roomId) return false
      analytics.track({ name: 'call_device_switched', roomId, kind, input })
      return callMedia.switchDevice(kind, deviceId)
    },
    fetchCall: async roomId => {
      const members = await calls.fetchCallMembers(roomId)
      return {
        members,
        peopleCount: countCallPeople(members),
        isJoined: session?.roomId === roomId
      }
    },
    fetchIncomingCalls: async ownUserId => {
      const roomIds = await calls.fetchActiveCallRoomIds()
      for (const roomId of attended) {
        // Not the call going on: its members may not have reached the room yet
        if (!roomIds.includes(roomId) && session?.roomId !== roomId) {
          attended.delete(roomId)
        }
      }
      if (roomIds.length === 0) return []
      // A call rings while the ring of whoever started it lasts, unless the
      // user declined it (ringAsks)
      const directIds = new Set(
        (await roomList.fetchRoomList())
          .filter(item => item.room.kind === 'direct')
          .map(item => item.room.id)
      )
      const rings = await calls.fetchRings()
      const now = Date.now()
      const ringing = await Promise.all(
        roomIds.map(async roomId => {
          const members = await calls.fetchCallMembers(roomId)
          return !attended.has(roomId) &&
            isRinging(
              members,
              ownUserId,
              ringAsks(
                rings.find(ring => ring.roomId === roomId),
                members,
                ownUserId,
                directIds.has(roomId),
                now
              ),
              session?.roomId === roomId,
              await calls.fetchLeftAt(roomId, ownUserId)
            )
            ? roomId
            : null
        })
      )
      return ringing.filter((roomId): roomId is string => roomId !== null)
    },
    fetchRings: () => calls.fetchRings(),
    decline: (roomId, input) => {
      analytics.track({ name: 'call_declined', roomId, input })
      return calls.saveDecline(roomId)
    },
    declinedCalls: () => declinedCalls,
    fetchActiveCalls: () => calls.fetchActiveCallRoomIds(),
    currentRoomId: () => session?.roomId ?? null,
    frameState: frameJoin.state,
    frameRoomId: frameJoin.roomId,
    isEncrypted: () => session?.isEncrypted ?? false,
    meet,
    toggleRecording: input =>
      act('recording', (actions, call) => {
        // Meet runs one recording in a room: the other waits for it to end
        const running = callMedia.recordingMode()
        if (running === 'transcript') {
          return Promise.resolve({ ok: false, error: 'meet_failed' })
        }
        const isOn = running === null
        analytics.track({
          name: 'call_recording_toggled',
          roomId: call.roomId,
          isOn,
          input
        })
        return isOn ? actions.startRecording(call) : actions.stopRecording(call)
      }),
    toggleSubtitles: input =>
      act('subtitles', async (actions, call) => {
        if (call.isCaptioning || call.hasStartedSubtitles) {
          call.isCaptioning = !call.isCaptioning
          return { ok: true }
        }
        analytics.track({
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
      }),
    toggleTranscription: input =>
      act('transcription', (actions, call) => {
        const running = callMedia.recordingMode()
        if (running === 'screen_recording') {
          return Promise.resolve({ ok: false, error: 'meet_failed' })
        }
        const isOn = running === null
        analytics.track({
          name: 'call_transcription_toggled',
          roomId: call.roomId,
          isOn,
          input
        })
        return isOn
          ? actions.startTranscription(call)
          : actions.stopTranscription(call)
      }),
    toggleHand: input =>
      act('hand', (actions, call) => {
        const isRaised = !callMedia
          .tiles()
          .some(tile => tile.isLocal && !tile.isScreen && tile.hasHandRaised)
        analytics.track({
          name: 'call_hand_toggled',
          roomId: call.roomId,
          isRaised,
          input
        })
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
  // In a direct call, the one who stays leaves too once the other left: it
  // ends, nobody rings (Bob, 2026-10-22). A group call goes on.
  calls.subscribe(() => {
    const current = session
    if (!current?.isDirect) return
    void (async () => {
      const members = await calls.fetchCallMembers(current.roomId)
      if (session !== current) return
      if (countCallPeople(members) > 1) {
        current.hasHadPeer = true
        return
      }
      if (current.hasHadPeer) {
        await controls.leave('auto')
        return
      }
      // The other declined: nobody will come
      if (!(await calls.fetchIsRingDeclined(current.roomId))) return
      if (session !== current) return
      declinedCalls += 1
      await controls.leave('auto')
    })()
  })
  return controls
}
