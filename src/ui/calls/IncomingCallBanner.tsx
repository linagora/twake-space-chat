import { useEffect, useRef, useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Alert, Button } from '@linagora/twake-mui'

import { CallInvite } from '@/ds/CallInvite/CallInvite'

import { PersonAvatar } from '../PersonAvatar'
import { useChatApp } from '../chatAppContext'
import { useDoNotDisturb } from '../useDoNotDisturb'
import { useI18n } from '../useI18n'
import { saveDeclined, useDeclined } from './declinedCalls'
import { type RingDescription, stillRings } from './ringingCall'
import {
  answerRing,
  useAnswerRequest,
  useCaller,
  useIncomingCalls,
  useRingAlert,
  useRingingRoom
} from './useIncomingRing'
import { useCallWindowAtClick, useJoinCall } from './useJoinCall'

/**
 * Whether a call rings for the user: not declined, not the one they are in,
 * and not in « Do not disturb » (the master push rule, silent until it is
 * read). The same reading as the banner's. Used by `AssistantQuestionHost`,
 * which holds its card while a call rings.
 */
export function useIsRinging(): boolean {
  const { app, userId } = useChatApp()
  const declined = useDeclined(userId)
  const { calls } = useIncomingCalls(false)
  const doNotDisturb = useDoNotDisturb() !== false
  const state = {
    asked: null,
    answering: null,
    declined,
    currentRoomId: app.calls.callControls?.currentRoomId() ?? null
  }
  return !doNotDisturb && calls.ringing.some(id => stillRings(id, state))
}

/**
 * The ring on screen: a banner above the call the user is in, the call stays
 * usable; otherwise a dialog centred over the app, as a phone rings: hard to
 * miss. Used by `IncomingCallBanner`.
 */
function RingingCall({
  ring,
  isInCall,
  isAnswering,
  answerError,
  onAnswer,
  onDecline
}: {
  ring: RingDescription
  isInCall: boolean
  isAnswering: boolean
  answerError: string | null
  onAnswer: () => void
  onDecline: () => void
}): ReactElement {
  const { t } = useI18n()
  const { name, roomName, inRoom } = ring
  if (isInCall) {
    return (
      <Alert
        severity="info"
        role="alert"
        data-testid="incoming-call"
        action={
          <>
            <Button data-testid="decline-call" onClick={onDecline}>
              {t('call.decline')}
            </Button>
            <Button
              variant="contained"
              data-testid="answer-call"
              onClick={onAnswer}
            >
              {t('call.answer')}
            </Button>
          </>
        }
      >
        {inRoom
          ? t('call.incomingIn', { name, room: roomName })
          : t('call.incoming', { name })}
      </Alert>
    )
  }
  return (
    <CallInvite
      open
      data-testid="incoming-call"
      answerTestId="answer-call"
      declineTestId="decline-call"
      name={name}
      avatar={
        <PersonAvatar
          name={name}
          mxcUrl={inRoom ? ring.avatarUrl : null}
          size={96}
        />
      }
      subtitle={answerError ?? (isAnswering ? t('call.connecting') : ring.body)}
      isAnswering={isAnswering}
      declineLabel={t('call.decline')}
      answerLabel={t('call.answer')}
      onDecline={onDecline}
      onAnswer={onAnswer}
    />
  )
}

/**
 * « Pierre is calling you » (« … in General » for a group, D134): a call
 * rings until joined or declined. A
 * declined call stays quiet, reload included, until it ends; one that rings
 * during another call is a banner, never a dialog over the call. In « Do
 * not disturb », nothing: the room still says a call goes on.
 *
 * Composes the hooks of `useIncomingRing`: the room that rings, its caller,
 * its notification and the answer asked from elsewhere; keeps the answering
 * state, the one state it renders from. Used by `RoomsScreen`, `EmbedCall`
 * and `BackgroundAccount`.
 */
export function IncomingCallBanner({
  isEmbedded = false,
  onAnswer
}: {
  /**
   * In the frame of Twake Space (D110): the ring takes the page of Space,
   * and the call is answered in place, the room shown stays.
   */
  isEmbedded?: boolean
  /**
   * For an account not on screen (D373): puts it on screen at the room,
   * whose ring then answers there.
   */
  onAnswer?: (roomId: string) => void
} = {}): ReactElement | null {
  const { t } = useI18n()
  const { app, userId } = useChatApp()
  const controls = app.calls.callControls
  const join = useJoinCall()
  const openCallWindow = useCallWindowAtClick()
  const navigate = useNavigate()
  // The master push rule of the account (D652); unknown yet, a ring would
  // show for a moment and go: silent until it is read
  const doNotDisturb = useDoNotDisturb() !== false
  // Answered: the ring stops at once, the call takes seconds to connect
  const [answering, setAnswering] = useState<string | null>(null)
  const [answerError, setAnswerError] = useState<string | null>(null)
  const ringing = useRingingRoom(answering)
  const { roomId, room } = ringing
  const caller = useCaller(room, roomId)
  const isAnswering = roomId === answering
  useRingAlert({
    roomId,
    isAnswering,
    isPending: caller.isPending,
    isInCall: ringing.isInCall,
    isEmbedded,
    doNotDisturb,
    notice: { name: caller.name, body: caller.body, room, rings: ringing.rings }
  })
  // Set below to the answer of this render, called by the answer on arrival
  const answerOnArrival = useRef<() => void>(() => undefined)
  useAnswerRequest({
    roomId,
    isRoomKnown: room !== undefined,
    isAskedOver: ringing.isAskedOver,
    onAnswer,
    userId,
    answer: answerOnArrival
  })
  // That ring is over: its failure says nothing of the next one
  useEffect(() => {
    if (!roomId) setAnswerError(null)
  }, [roomId])
  if (!controls || !roomId) return null

  const answer = (): void => {
    answerRing({
      controls,
      join,
      roomId,
      room,
      userId,
      declined: ringing.declined,
      isEmbedded,
      onAnswer,
      navigate,
      setAnswering,
      setAnswerError,
      t
    })
  }
  answerOnArrival.current = answer
  // Silent, but a click of the user on a notification still answers (one
  // shown before the rule was on, or by another tab), and says how it goes
  if (doNotDisturb && !isAnswering && answerError === null) return null
  const decline = (): void => {
    setAnswerError(null)
    saveDeclined(userId, [...ringing.declined, roomId])
    // The caller is told when it can be: declined here in any case
    void controls.decline(roomId, 'pointer').catch(() => undefined)
  }
  return (
    <RingingCall
      ring={caller}
      isInCall={ringing.isInCall}
      isAnswering={isAnswering}
      answerError={answerError}
      onAnswer={() => {
        // The click alone may open the window: the answer from the
        // notification of the system (answerOnArrival) has no gesture. Another
        // account answers on its own screen: no window from here
        if (!onAnswer) openCallWindow()
        answer()
      }}
      onDecline={decline}
    />
  )
}
