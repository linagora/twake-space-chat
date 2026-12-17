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

const restartKeys = (d: JoinDeps, roomId: string, encrypted: boolean): void => {
  d.state.stopKeys?.()
  d.state.stopKeys = encrypted
    ? d.calls.subscribeMediaKeys(roomId, (key, index, participantId) => {
        d.callMedia.setMediaKey(key, index, participantId)
      })
    : null
}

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

const startsQuietly = async (d: JoinDeps, roomId: string): Promise<boolean> =>
  (await d.calls.fetchCallMembers(roomId)).length === 0 &&
  !(await isVoiceRoom(d, roomId))

const notifyOf = (
  choice: CallChoice,
  isNotifying: boolean
): { isRinging: boolean; isQuiet?: true } =>
  isNotifying && choice.withoutRing
    ? { isRinging: false, isQuiet: true }
    : { isRinging: isNotifying }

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
    ...notifyOf(call.choice, isStarting && !isVoice),
    isEncrypted: call.encrypted
  })
  if (!joined.ok) return joined
  if (call.isCancelled?.()) {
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
