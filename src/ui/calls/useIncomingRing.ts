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

/** A ring ends with no event to say so: read again while one rings. */
const READ_RINGING_EVERY_MS = 5000

const readAgainWhileRinging = (query: {
  state: { data: Calls | undefined }
}): number | false =>
  (query.state.data?.ringing.length ?? 0) > 0 ? READ_RINGING_EVERY_MS : false

/**
 * The calls of the account on screen, and whether they were read once synced.
 *
 * A TanStack query keyed by the sync state, re-rendered by the call updates;
 * the banner reads it again every 5 s while a call rings, `useIsRinging` does
 * not. Used by `useRingingRoom` and `useIsRinging`.
 */
export function useIncomingCalls(pollWhileRinging: boolean): {
  calls: Calls
  isSynced: boolean
} {
  const { app, accountKey, userId } = useChatApp()
  const controls = app.calls.callControls
  useCallUpdates(controls)
  // Before the first sync no call is known yet: nothing is forgotten then
  const { data: syncState = 'initial' } = useQuery(
    syncStateQuery(app, accountKey)
  )
  // Read again once synced: the calls read before say nothing (the news of
  // the sync and of the calls may come in any order, D19)
  // eslint-disable-next-line @tanstack/query/exhaustive-deps -- controls comes from app, which accountKey already names; userId is the account's
  const { data: calls = NO_CALLS, isSuccess } = useQuery({
    queryKey: chatKeys.incomingCalls(accountKey, syncState === 'ready'),
    enabled: controls !== null,
    queryFn: () => readCalls(controls, userId),
    refetchInterval: pollWhileRinging ? readAgainWhileRinging : false
  })
  return { calls, isSynced: isSuccess && syncState === 'ready' }
}

/**
 * The room that rings in the banner, with what the banner needs around it.
 *
 * Reads the calls and the declined rooms, forgets the declines of the calls
 * that ended (an Effect: the write tells the other components, never during a
 * render), then picks the room with `pickRing`. Used by `IncomingCallBanner`.
 */
export function useRingingRoom(answering: string | null): {
  roomId: string | undefined
  room: Room | undefined
  declined: readonly string[]
  rings: Calls['rings']
  isInCall: boolean
  isAskedOver: boolean
} {
  const { app, accountKey, userId } = useChatApp()
  // Declined here, or in another tab or frame
  const declined = useDeclined(userId)
  const { calls, isSynced } = useIncomingCalls(true)
  const { data: rooms = [] } = useQuery(roomListQuery(app, accountKey))
  // A call that ended is forgotten: the next one rings again. Not before:
  // left while others stay, it would ring again in the other pages
  useEffect(() => {
    if (!isSynced) return
    const stillOn = declined.filter(id => calls.active.includes(id))
    if (stillOn.length !== declined.length) saveDeclined(userId, stillOn)
  }, [declined, calls.active, isSynced, userId])
  const currentRoomId = app.calls.callControls?.currentRoomId() ?? null
  const asked = answerAsked(userId)
  const { roomId, isAskedRinging } = pickRing(calls.ringing, {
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
    // Synced, and that ring is over: the next call rings, it was not clicked on
    isAskedOver: asked !== null && isSynced && !isAskedRinging
  }
}

/**
 * Who calls and what the ring says, from the room and, for a group, from the
 * call and its members (two TanStack queries, off for a direct room).
 * `isPending`: a group whose call is not read yet. Used by `IncomingCallBanner`.
 */
export function useCaller(
  room: Room | undefined,
  roomId: string | undefined
): RingDescription & { isPending: boolean } {
  const { t } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  // A group says who calls, and where: the first other one in the call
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

/**
 * The ring, and a notification of the system when the app is not looked at
 * (D106), until the call is answered, declined or over; in the frame of Twake
 * Space, the page of Space too (D110).
 *
 * An Effect that tells the notifications of the room that rings, and stops
 * them on cleanup. The notice is read from a ref, so that a new name or body
 * does not tell the ring again. Used by `IncomingCallBanner`.
 */
export function useRingAlert(alert: {
  roomId: string | undefined
  isAnswering: boolean
  /** A group waits for its caller, not to ring twice. */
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

/**
 * Answered from a notification or another account: the ring of this one
 * answers, once its room says whether it is a direct call; and a request whose
 * ring is over is dropped. Two Effects; the request comes with a navigation,
 * which renders this banner again. Used by `IncomingCallBanner`.
 */
export function useAnswerRequest(request: {
  roomId: string | undefined
  isRoomKnown: boolean
  isAskedOver: boolean
  onAnswer: ((roomId: string) => void) | undefined
  userId: string
  /** The answer of the latest render, set by the banner. */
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

/** What answering a ring needs: the ring, and how the banner shows it. */
interface Answering {
  controls: CallControls
  /** From `useJoinCall`: the join that knows whether to draw the frame of Meet. */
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

/**
 * Answers a ring: puts the account on screen when it is not (D373), or joins
 * the call here. Used by the answer button of `IncomingCallBanner` and by its
 * answer on arrival.
 */
export function answerRing(ring: Answering): void {
  const { controls, roomId, userId } = ring
  if (ring.onAnswer) {
    askToAnswer(roomId, userId)
    ring.onAnswer(roomId)
    return
  }
  // The other tabs and frames go quiet first, or one of them takes the
  // ring over while this one connects (D108); this one shows « connecting »
  // until answering is over, then forgets the ring (ended or answered)
  ring.setAnswering(roomId)
  saveDeclined(userId, [...ring.declined, roomId])
  if (!ring.isEmbedded)
    void ring.navigate(`/rooms/${encodeURIComponent(roomId)}`)
  ring.setAnswerError(null)
  void (async () => {
    try {
      // Ended before the click: answering would start a call of its own,
      // ringing everyone
      if ((await controls.fetchCall(roomId)).peopleCount === 0) {
        // No call for the window asked at the click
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
        // The others ring again: the call was not answered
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
