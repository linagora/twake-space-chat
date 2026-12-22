import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { useLocation, type NavigateFunction } from 'react-router'

import { type CallControls } from '@/application/useCases/calls'
import { type Room } from '@/domain/room'

import { useChatApp } from '../chatAppContext'
import {
  callQuery,
  chatKeys,
  membersQuery,
  roomListQuery,
  syncStateQuery
} from '../queries'
import { type Translate, useI18n } from '../useI18n'
import {
  answerAsked,
  askToAnswer,
  cancelAnswerRequest,
  takeAnswerRequest
} from './answerRequest'
import { declinedSnapshot, saveDeclined, useDeclined } from './declinedCalls'
import { dropCallWindow } from './popOut'
import {
  callNotice,
  type Calls,
  describeRing,
  findCaller,
  NO_CALLS,
  pickRing,
  readCalls,
  type RingDescription,
  type RingNotice
} from './ringingCall'
import {
  describeCallError,
  joinChoice,
  useCallUpdates,
  useFullPage
} from './useCall'
import { type useJoinCall } from './useJoinCall'

const READ_RINGING_EVERY_MS = 5000

const readAgainWhileRinging = (query: {
  state: { data: Calls | undefined }
}): number | false =>
  (query.state.data?.ringing.length ?? 0) > 0 ? READ_RINGING_EVERY_MS : false

export function useIncomingCalls(pollWhileRinging: boolean): {
  calls: Calls
  isSynced: boolean
} {
  const { app, accountKey, userId } = useChatApp()
  const controls = app.calls.callControls
  useCallUpdates(controls)
  const { data: syncState = 'initial' } = useQuery(
    syncStateQuery(app, accountKey)
  )
  // eslint-disable-next-line @tanstack/query/exhaustive-deps -- controls comes from app, which accountKey already names; userId is the account's
  const { data: calls = NO_CALLS, isSuccess } = useQuery({
    queryKey: chatKeys.incomingCalls(accountKey, syncState === 'ready'),
    enabled: controls !== null,
    queryFn: () => readCalls(controls, userId),
    refetchInterval: pollWhileRinging ? readAgainWhileRinging : false
  })
  return { calls, isSynced: isSuccess && syncState === 'ready' }
}

export function useRingingRoom(
  answering: string | null,
  onlyRoomId?: string
): {
  roomId: string | undefined
  room: Room | undefined
  declined: readonly string[]
  rings: Calls['rings']
  isInCall: boolean
  isAskedOver: boolean
} {
  const { app, accountKey, userId } = useChatApp()
  const declined = useDeclined(userId)
  const { calls, isSynced } = useIncomingCalls(true)
  const { data: rooms = [] } = useQuery(roomListQuery(app, accountKey))
  useEffect(() => {
    if (!isSynced) return
    const stillOn = declined.filter(id => calls.active.includes(id))
    if (stillOn.length !== declined.length) saveDeclined(userId, stillOn)
  }, [declined, calls.active, isSynced, userId])
  const currentRoomId = app.calls.callControls?.currentRoomId() ?? null
  const requested = answerAsked(userId)
  const asked = onlyRoomId && requested !== onlyRoomId ? null : requested
  const ringing = onlyRoomId
    ? calls.ringing.filter(roomId => roomId === onlyRoomId)
    : calls.ringing
  const { roomId, isAskedRinging } = pickRing(ringing, {
    asked,
    answering,
    declined,
    currentRoomId
  })
  return {
    roomId,
    room: rooms.find(entry => entry.room.id === roomId)?.room,
    declined,
    rings: calls.rings,
    isInCall: currentRoomId !== null,
    isAskedOver: asked !== null && isSynced && !isAskedRinging
  }
}

export function useCaller(
  room: Room | undefined,
  roomId: string | undefined
): RingDescription & { isPending: boolean } {
  const { t } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const isGroup = room !== undefined && room.kind !== 'direct'
  const { data: call, isPending } = useQuery({
    ...callQuery(app, accountKey, roomId ?? ''),
    enabled: app.calls.callControls !== null && isGroup
  })
  const { data: members = [] } = useQuery({
    ...membersQuery(app, accountKey, roomId ?? ''),
    enabled: isGroup
  })
  return {
    ...describeRing(room, isGroup, findCaller(call, members, userId), t),
    isPending: isGroup && isPending
  }
}

export function useRingAlert(alert: {
  roomId: string | undefined
  isAnswering: boolean
  isPending: boolean
  isInCall: boolean
  isEmbedded: boolean
  doNotDisturb: boolean
  notice: RingNotice
}): void {
  const { t } = useI18n()
  const { app } = useChatApp()
  const { isInCall } = alert
  const ringingRoomId =
    app.calls.callControls &&
    !alert.doNotDisturb &&
    !alert.isAnswering &&
    !alert.isPending
      ? alert.roomId
      : undefined
  const notice = useRef(alert.notice)
  notice.current = alert.notice
  useEffect(() => {
    if (!ringingRoomId) return undefined
    return app.notifications.tellIncomingCall(
      callNotice(ringingRoomId, notice.current, isInCall, t)
    )
  }, [app, ringingRoomId, isInCall, t])
  useFullPage(alert.isEmbedded && ringingRoomId !== undefined)
}

export function useAnswerRequest(request: {
  roomId: string | undefined
  isRoomKnown: boolean
  isAskedOver: boolean
  onAnswer: ((roomId: string) => void) | undefined
  userId: string
  answer: { current: () => void }
}): void {
  const { roomId, isRoomKnown, onAnswer, userId, answer } = request
  const { key: navigation } = useLocation()
  useEffect(() => {
    if (
      !onAnswer &&
      roomId &&
      isRoomKnown &&
      takeAnswerRequest(roomId, userId)
    ) {
      answer.current()
    }
  }, [roomId, isRoomKnown, onAnswer, userId, navigation, answer])
  const isAskedOver = !onAnswer && request.isAskedOver
  useEffect(() => {
    if (isAskedOver) cancelAnswerRequest()
  }, [isAskedOver])
}

interface Answering {
  controls: CallControls
  join: ReturnType<typeof useJoinCall>
  roomId: string
  room: Room | undefined
  userId: string
  declined: readonly string[]
  isEmbedded: boolean
  onAnswer: ((roomId: string) => void) | undefined
  navigate: NavigateFunction
  setAnswering: (roomId: string | null) => void
  setAnswerError: (error: string | null) => void
  t: Translate
}

export function answerRing(ring: Answering): void {
  const { controls, roomId, userId } = ring
  if (ring.onAnswer) {
    askToAnswer(roomId, userId)
    ring.onAnswer(roomId)
    return
  }
  ring.setAnswering(roomId)
  saveDeclined(userId, [...ring.declined, roomId])
  if (!ring.isEmbedded)
    void ring.navigate(`/rooms/${encodeURIComponent(roomId)}`)
  ring.setAnswerError(null)
  void (async () => {
    try {
      if ((await controls.fetchCall(roomId)).peopleCount === 0) {
        dropCallWindow()
        return
      }
      const result = await ring.join(
        roomId,
        joinChoice(),
        ring.room?.kind === 'direct',
        'pointer'
      )
      if (result?.ok === false) {
        saveDeclined(
          userId,
          declinedSnapshot(userId).filter(id => id !== roomId)
        )
        ring.setAnswerError(
          describeCallError(result.error, ring.t, result.status)
        )
      }
    } finally {
      ring.setAnswering(null)
    }
  })()
}
