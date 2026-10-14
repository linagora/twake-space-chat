import { useQuery } from '@tanstack/react-query'
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement
} from 'react'
import { useLocation, useNavigate } from 'react-router'

import { OverlayPortal } from '@linagora/twake-mui'

import { findPreferredLanguage } from '@/app/languages'
import { type AskedQuestion } from '@/application/ports/AssistantQuestions'
import { describeMeetingTime } from '@/domain/meetingTime'
import { AssistantQuestionCard } from '@/ds/AssistantQuestionCard/AssistantQuestionCard'

import { answerWord, type YesOrNo } from './answerWords'
import { useCallRoomId } from './calls/useCall'
import { useChatApp } from './chatAppContext'
import { roomListQuery } from './queries'
import { useI18n } from './useI18n'
import { useMyBot } from './useMyBot'

const CHANNEL = 'twake-chat.question'
const LOCK = (questionId: string): string => `twake-chat.question:${questionId}`

interface Closed {
  type: 'answered' | 'dismissed'
  id: string
}

const subscribeVisibility = (listener: () => void): (() => void) => {
  document.addEventListener('visibilitychange', listener)
  return () => {
    document.removeEventListener('visibilitychange', listener)
  }
}
const isVisible = (): boolean => document.visibilityState === 'visible'

/**
 * Whether this tab or frame shows the card of `questionId`: one does, the
 * one that holds the lock, and only while it is visible (the lock goes to
 * another visible tab when this one hides, as the ring does, D108). Without
 * Web Locks every one shows it; the channel below still closes them all.
 */
function useHoldsDisplay(questionId: string | null): boolean {
  const isShown = useSyncExternalStore(subscribeVisibility, isVisible)
  const [held, setHeld] = useState<string | null>(null)
  const canLock = typeof navigator !== 'undefined' && 'locks' in navigator
  useEffect(() => {
    if (questionId === null || !canLock || !isShown) return undefined
    const stop = new AbortController()
    let release: (() => void) | undefined
    navigator.locks
      .request(LOCK(questionId), { signal: stop.signal }, () => {
        setHeld(questionId)
        return new Promise<void>(resolve => {
          release = resolve
        })
      })
      .catch(() => undefined)
    return () => {
      stop.abort()
      release?.()
      setHeld(null)
    }
  }, [questionId, canLock, isShown])
  return questionId !== null && isShown && (!canLock || held === questionId)
}

/**
 * The yes/no question of the assistant as a card over the whole app, top
 * right, whatever room or page is open (D192): a shortcut to the assistant
 * room, where the question stays under the message. Not a notification of
 * the system. One tab or frame shows it (a lock), the answer goes out once
 * (the worker), and it closes everywhere when answered or dismissed.
 */
export function AssistantQuestionHost({
  isEmbedded = false
}: {
  isEmbedded?: boolean
}): ReactElement | null {
  const { t, lang } = useI18n()
  const { app, accountKey, assistantCreatorId = null } = useChatApp()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const botId = useMyBot()?.userId ?? null
  const [question, setQuestion] = useState<AskedQuestion | null>(null)
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set())
  const [clockFloor, setClockFloor] = useState(0)
  const [isSending, setIsSending] = useState(false)
  const [failed, setFailed] = useState(false)
  const callRoomId = useCallRoomId()
  const { data: rooms = [] } = useQuery(roomListQuery(app, accountKey))

  const watchQuestions = app.assistant.watchQuestions
  useEffect(
    () =>
      watchQuestions?.(
        assistantCreatorId === null ? [] : [assistantCreatorId],
        setQuestion
      ),
    // The assistant may arrive (or be activated) after the start
    [watchQuestions, assistantCreatorId, botId]
  )

  const questionId = question?.questionId ?? null
  const hasClosed = questionId !== null && closed.has(questionId)
  const markClosed = (id: string): void => {
    setClosed(previous => new Set(previous).add(id))
  }
  const channel = useRef<BroadcastChannel | null>(null)
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined
    const opened = new BroadcastChannel(CHANNEL)
    channel.current = opened
    // Answered or dismissed in another tab or frame
    const onMessage = (event: MessageEvent): void => {
      const data = event.data as Partial<Closed> | null
      if (typeof data?.id === 'string') markClosed(data.id)
    }
    opened.addEventListener('message', onMessage)
    return () => {
      opened.removeEventListener('message', onMessage)
      opened.close()
      channel.current = null
    }
  }, [])
  const finish = (type: Closed['type']): void => {
    if (questionId === null) return
    markClosed(questionId)
    channel.current?.postMessage({ type, id: questionId })
  }
  useEffect(() => {
    setIsSending(false)
    setFailed(false)
  }, [questionId])

  // Closes at its time, even if the worker's own timer is a little late
  const closesAt = question?.closesAt ?? null
  useEffect(() => {
    if (closesAt === null) return undefined
    const timer = setTimeout(() => {
      setClockFloor(closesAt)
    }, closesAt - Date.now())
    return () => {
      clearTimeout(timer)
    }
  }, [closesAt])
  const isOver =
    closesAt !== null && Math.max(Date.now(), clockFloor) >= closesAt

  const isAssistantRoomShown =
    question !== null &&
    (pathname === `/rooms/${encodeURIComponent(question.roomId)}` ||
      pathname === `/embed/rooms/${encodeURIComponent(question.roomId)}`)
  const isWanted =
    question !== null &&
    !hasClosed &&
    !isOver &&
    !isAssistantRoomShown &&
    callRoomId === null
  const holdsDisplay = useHoldsDisplay(isWanted ? questionId : null)
  const isShown = isWanted && holdsDisplay

  useEffect(() => {
    if (!isShown) return
    app.tracking.analytics.track({
      name: 'assistant_question_shown',
      roomId: question.roomId
    })
    // Once per question, not per render
  }, [isShown, questionId])

  useEffect(() => {
    if (!isShown) return undefined
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        finish('dismissed')
        track('assistant_question_dismissed', 'keyboard')
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
    }
  }, [isShown, questionId])

  if (!isShown) return null

  function track(
    name: 'assistant_question_opened' | 'assistant_question_dismissed',
    input: 'pointer' | 'keyboard'
  ): void {
    if (question === null) return
    app.tracking.analytics.track({ name, roomId: question.roomId, input })
  }

  const answer = (choice: YesOrNo): void => {
    const answerQuestion = app.assistant.answerQuestion
    if (!answerQuestion) return
    setIsSending(true)
    setFailed(false)
    void (async () => {
      const result = await answerQuestion(
        question,
        answerWord(choice, findPreferredLanguage(lang)),
        choice,
        'pointer'
      )
      if (result.ok || result.error === 'already_answered') {
        finish('answered')
        return
      }
      setIsSending(false)
      setFailed(true)
    })()
  }

  const open = (): void => {
    track('assistant_question_opened', 'pointer')
    finish('dismissed')
    const path = `/rooms/${encodeURIComponent(question.roomId)}`
    // A page under /embed/ keeps its one room (D144): a tab of Chat
    if (isEmbedded) window.open(path, '_blank', 'noopener')
    else void navigate(path)
  }

  const { showText } = app.notifications.fetchNotificationDevice().preferences
  const assistantName = t('assistant.questionCard.from')
  const { meeting } = question
  const roomName = rooms.find(entry => entry.room.id === meeting?.roomId)?.room
    .name
  const when = meeting
    ? describeMeetingTime(meeting.startTs, meeting.endTs, Date.now(), lang)
    : null
  const context = [roomName, when].filter(Boolean).join(' · ')
  const title = question.title ?? assistantName

  return (
    <OverlayPortal>
      <AssistantQuestionCard
        label={t('assistant.questionCard.label')}
        {...(context ? { context } : {})}
        title={title}
        {...(showText ? { body: question.text } : {})}
        yesLabel={t('assistant.answerYes')}
        noLabel={t('assistant.answerNo')}
        openLabel={
          isEmbedded
            ? t('assistant.questionCard.openInChat')
            : t('assistant.questionCard.open')
        }
        closeLabel={t('common.close')}
        {...(failed ? { failureText: t('assistant.answerNotSent') } : {})}
        isDisabled={isSending}
        onAnswer={answer}
        onOpen={open}
        onClose={() => {
          track('assistant_question_dismissed', 'pointer')
          finish('dismissed')
        }}
      />
    </OverlayPortal>
  )
}
