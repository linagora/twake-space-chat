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

export function IncomingCallBanner({
  isEmbedded = false,
  onAnswer,
  onlyRoomId
}: {
  isEmbedded?: boolean
  onAnswer?: (roomId: string) => void
  /** A direct-chat intent only shows calls from its room. */
  onlyRoomId?: string
} = {}): ReactElement | null {
  const { t } = useI18n()
  const { app, userId } = useChatApp()
  const controls = app.calls.callControls
  const join = useJoinCall()
  const openCallWindow = useCallWindowAtClick()
  const navigate = useNavigate()
  const doNotDisturb = useDoNotDisturb() !== false
  const [answering, setAnswering] = useState<string | null>(null)
  const [answerError, setAnswerError] = useState<string | null>(null)
  const ringing = useRingingRoom(answering, onlyRoomId)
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
  const answerOnArrival = useRef<() => void>(() => undefined)
  useAnswerRequest({
    roomId,
    isRoomKnown: room !== undefined,
    isAskedOver: ringing.isAskedOver,
    onAnswer,
    userId,
    answer: answerOnArrival
  })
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
  if (doNotDisturb && !isAnswering && answerError === null) return null
  const decline = (): void => {
    setAnswerError(null)
    saveDeclined(userId, [...ringing.declined, roomId])
    void controls.decline(roomId, 'pointer').catch(() => undefined)
  }
  return (
    <RingingCall
      ring={caller}
      isInCall={ringing.isInCall}
      isAnswering={isAnswering}
      answerError={answerError}
      onAnswer={() => {
        if (!onAnswer) openCallWindow()
        answer()
      }}
      onDecline={decline}
    />
  )
}
