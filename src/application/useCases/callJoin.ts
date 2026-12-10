import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type CallMedia } from '@/application/ports/CallMedia'
import { type Calls } from '@/application/ports/Calls'
import { type RoomList } from '@/application/ports/RoomList'
import { type RoomManagement } from '@/application/ports/RoomManagement'
import {
  type CallChoice,
  type CallError,
  type CallJoinResult
} from '@/domain/call'
import { type Result } from '@/domain/result'

import { type makeFrameJoin } from './callFrameJoin'
import { type CallState } from './callState'

export interface JoinDeps {
  calls: Calls
  callMedia: CallMedia
  roomList: Pick<RoomList, 'fetchRoomList'>
  analytics: Analytics
  state: CallState
  /** The account to invite where a call starts (`side_service.user_id`). */
  sideServiceUserId?: string | null
  roomManagement?: Pick<RoomManagement, 'fetchMembers' | 'saveMemberInvite'>
}

type Connected =
  | { ok: true; focusUrl: string; token: string; encrypted: boolean }
  | { ok: false; error: CallError; status?: number }

interface Announce {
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
}

const frameFailed = (): Result<CallError> => ({
  ok: false,
  error: 'frame_failed'
})

export const isVoiceRoom = async (
  d: JoinDeps,
  roomId: string
): Promise<boolean> =>
  (await d.roomList.fetchRoomList()).some(
    item => item.room.id === roomId && item.room.isVoice === true
  )

/** The keys first: the media is encrypted from its first frame. */
const restartKeys = (d: JoinDeps, roomId: string, encrypted: boolean): void => {
  d.state.stopKeys?.()
  d.state.stopKeys = encrypted
    ? d.calls.subscribeMediaKeys(roomId, (key, index, participantId) => {
        d.callMedia.setMediaKey(key, index, participantId)
      })
    : null
}

/**
 * The media of the call, connected before the user is announced (D25): the
 * call server, the encryption of a call going on, the keys, then LiveKit,
 * inputs off (opened once the user is announced).
 */
const connectMedia = async (
  d: JoinDeps,
  roomId: string,
  choice: CallChoice
): Promise<Connected> => {
  d.callMedia.preload?.()
  const focusUrl = await d.calls.fetchFocusUrl()
  if (!focusUrl) return { ok: false, error: 'no_focus' }
  const server = await d.calls.fetchCallServer(roomId, focusUrl)
  if (!server.ok) {
    return { ok: false, error: server.error, status: server.status }
  }
  // The room decides (D430)
  const encrypted = await d.calls.fetchCallEncryption(roomId)
  restartKeys(d, roomId, encrypted)
  const connected = await d.callMedia.connect(
    { ...server.server, isEncrypted: encrypted },
    { ...choice, withMicrophone: false, withCamera: false }
  )
  if (!connected.ok) return { ok: false, error: connected.error }
  return { ok: true, focusUrl, token: server.server.token, encrypted }
}

const rememberThread = async (
  d: JoinDeps,
  call: Announce,
  isVoice: boolean,
  isStarting: boolean
): Promise<void> => {
  if (!call.threadRoot || !isStarting || call.isDirect || isVoice) return
  await d.calls
    .saveCallThreadRoot(call.roomId, call.threadRoot)
    .catch(() => undefined)
}

const startSession = (d: JoinDeps, call: Announce): void => {
  const { roomId } = call
  d.state.session = {
    roomId,
    token: call.token,
    isEncrypted: call.encrypted,
    isCaptioning: false,
    hasStartedSubtitles: false,
    isDirect: call.isDirect,
    hasHadPeer: false,
    leaveTimer: null,
    closeFrame: call.closeFrame
  }
  d.state.attended.add(roomId)
  d.analytics.track({ name: 'call_joined', roomId })
  d.state.notify()
}

/** The call really starts, in a room that is no voice room (for a start without ring). */
/**
 * Invites the account of the side service, which posts what Meet finishes
 * (recording, transcript) in the thread of the call, unless it is already
 * joined or invited. Never waited for and never fails: the call goes on.
 */
const inviteSideService = (
  d: JoinDeps,
  { roomId, encrypted }: Announce,
  isStartingInTheOpen: boolean
): void => {
  const { sideServiceUserId: userId, roomManagement } = d
  if (!userId || !roomManagement || encrypted || !isStartingInTheOpen) return
  void roomManagement
    .fetchMembers(roomId)
    .then(members =>
      members.some(member => member.userId === userId)
        ? undefined
        : roomManagement.saveMemberInvite(roomId, userId)
    )
    .catch(() => undefined)
}

/** The call really starts, in a room that is no voice room (for a start without ring). */
const startsQuietly = async (d: JoinDeps, roomId: string): Promise<boolean> =>
  (await d.calls.fetchCallMembers(roomId)).length === 0 &&
  !(await isVoiceRoom(d, roomId))

/** Who starts a call notifies the room: a ring, or a plain notification. */
const notifyOf = (
  choice: CallChoice,
  isNotifying: boolean
): { isRinging: boolean; isQuiet?: true } =>
  isNotifying && choice.withoutRing
    ? { isRinging: false, isQuiet: true }
    : { isRinging: isNotifying }

/**
 * Announces the user in the call, native or in a frame, and starts the
 * session. A voice room never rings: its call is always open (D61). The
 * chat of a call in a channel goes to a thread of its own (D105); a call
 * that does not start never opens one.
 */
export const announceJoin = async (
  d: JoinDeps,
  call: Announce
): Promise<Result<CallError>> => {
  const { roomId } = call
  const isVoice = await isVoiceRoom(d, roomId)
  const isStarting = (await d.calls.fetchCallMembers(roomId)).length === 0
  if (call.isStale?.()) return frameFailed()
  const joined = await d.calls.saveJoin(roomId, call.focusUrl, {
    isVideo: call.choice.withCamera,
    // Whoever starts the call rings, never who joins it: the SDK alone may
    // take a call for empty (its people not loaded as members of the room)
    ...notifyOf(call.choice, isStarting && !isVoice),
    isEncrypted: call.encrypted
  })
  if (!joined.ok) return joined
  if (call.isCancelled?.()) {
    // Not the call on screen any more: its session, media and keys stand
    call.closeFrame?.()
    await d.calls.saveLeave(roomId)
    return frameFailed()
  }
  await rememberThread(d, call, isVoice, isStarting)
  inviteSideService(d, call, isStarting && !isVoice)
  startSession(d, call)
  return { ok: true }
}

type FrameJoin = ReturnType<typeof makeFrameJoin>
type JoinArgs = [
  roomId: string,
  choice: CallChoice,
  isDirect: boolean,
  input: InputMethod,
  threadRoot?: string,
  inFrame?: boolean
]
type Fail = (
  roomId: string,
  error: CallError,
  status?: number
) => CallJoinResult

export interface JoinNowDeps extends JoinDeps {
  frameJoin: FrameJoin
  fail: Fail
}

const joinNative = async (
  d: JoinNowDeps,
  args: JoinArgs
): Promise<Result<CallError>> => {
  const [roomId, choice, isDirect, , threadRoot] = args
  const media = await connectMedia(d, roomId, choice)
  if (!media.ok) return d.fail(roomId, media.error, media.status)
  // Whoever starts the call rings everyone of the room (MSC4075): a
  // direct conversation as a group. The call server tells the others.
  const joined = await announceJoin(d, {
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
    await d.callMedia.disconnect()
    return d.fail(roomId, joined.error)
  }
  // After the announcement: a permission prompt may stay unanswered, and a
  // refusal (false) leaves the call listen-only, it never fails the join
  if (choice.withMicrophone) await d.callMedia.setMicrophone(true)
  if (choice.withCamera) await d.callMedia.setCamera(true)
  return joined
}

export const joinNow = async (
  d: JoinNowDeps,
  args: JoinArgs
): Promise<Result<CallError>> => {
  const [roomId, choice, , input, , inFrame] = args
  d.analytics.track({
    name: 'call_started',
    roomId,
    isVideo: choice.withCamera,
    input,
    ...(choice.withoutRing && (await startsQuietly(d, roomId))
      ? { isQuiet: true }
      : {})
  })
  // Held by another tab of this device: joining here would drop it
  if (
    d.state.session?.roomId !== roomId &&
    (await d.calls.fetchIsJoined(roomId))
  ) {
    return d.fail(roomId, 'joined_elsewhere')
  }
  d.frameJoin.cancel(roomId)
  if (d.state.session) {
    d.state.session.closeFrame?.()
    await d.callMedia.disconnect()
  }
  if (inFrame) {
    const framed = await d.frameJoin.tryJoin(args)
    if (framed) return framed
  }
  return joinNative(d, args)
}
