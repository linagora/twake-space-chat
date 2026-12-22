import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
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
import { questionKind } from '@/domain/assistantQuestion'
import { describeMeetingTime, describePeople } from '@/domain/meetingTime'
import {
  AssistantQuestionCard,
  AssistantQuestionStack
} from '@/ds/AssistantQuestionCard/AssistantQuestionCard'
import { LiveAnnouncement } from '@/ds/LiveAnnouncement/LiveAnnouncement'

import { useQuestionPopups } from './QuestionPopupsSetting'
import { answerOnce, QUESTION_CHANNEL } from './answerGuard'
import { answerWord, type YesOrNo } from './answerWords'
import { useIsRinging } from './calls/IncomingCallBanner'
import { useCallRoomId } from './calls/useCall'
import { useChatApp } from './chatAppContext'
import {
  chatKeys,
  membersQuery,
  personQuery,
  roomListQuery,
  syncStateQuery
} from './queries'
import { useI18n } from './useI18n'
import { useMyBot } from './useMyBot'

const LOCK = (questionId: string): string => `twake-chat.question:${questionId}`

const STACK_DEPTH = 3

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

interface Held {
  stop: AbortController
  release?: () => void
}

function useHeldQuestions(ids: readonly string[]): ReadonlySet<string> {
  const isShown = useSyncExternalStore(subscribeVisibility, isVisible)
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set())
  const locks = useRef(new Map<string, Held>())
  const canLock = typeof navigator !== 'undefined' && 'locks' in navigator
  const key = ids.join('|')
  useEffect(() => {
    if (!canLock) return
    const wanted = new Set(isShown ? ids : [])
    for (const [id, lock] of locks.current) {
      if (wanted.has(id)) continue
      lock.stop.abort()
      lock.release?.()
      locks.current.delete(id)
      setHeld(previous => {
        const next = new Set(previous)
        next.delete(id)
        return next
      })
    }
    for (const id of wanted) {
      if (locks.current.has(id)) continue
      const lock: Held = { stop: new AbortController() }
      locks.current.set(id, lock)
      navigator.locks
        .request(LOCK(id), { signal: lock.stop.signal }, () => {
          setHeld(previous => new Set(previous).add(id))
          return new Promise<void>(resolve => {
            lock.release = resolve
          })
        })
        .catch(() => undefined)
    }
    // ids is named by key
  }, [key, isShown, canLock])
  useEffect(
    () => () => {
      for (const lock of locks.current.values()) {
        lock.stop.abort()
        lock.release?.()
      }
      locks.current.clear()
    },
    []
  )
  if (!isShown) return new Set()
  return canLock ? held : new Set(ids)
}

export function AssistantQuestionHost({
  isEmbedded = false
}: {
  isEmbedded?: boolean
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey, assistantCreatorId = null } = useChatApp()
  const queryClient = useQueryClient()
  const popups = useQuestionPopups()
  const { data: syncState } = useQuery(syncStateQuery(app, accountKey))
  const { data: dismissed } = useQuery({
    queryKey: chatKeys.dismissedQuestions(accountKey),
    queryFn: () => app.assistant.fetchDismissedQuestions(),
    enabled: syncState === 'ready'
  })
  const { pathname } = useLocation()
  const botId = useMyBot()?.userId ?? null
  const [questions, setQuestions] = useState<readonly AskedQuestion[]>([])
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set())
  const [closeFailed, setCloseFailed] = useState<ReadonlySet<string>>(new Set())
  const [clockFloor, setClockFloor] = useState(0)
  const callRoomId = useCallRoomId()
  const isRinging = useIsRinging()
  const { showText } = app.notifications.fetchNotificationDevice().preferences

  const watchQuestions = app.assistant.watchQuestions
  useEffect(
    () =>
      watchQuestions?.(
        assistantCreatorId === null ? [] : [assistantCreatorId],
        setQuestions
      ),
    [watchQuestions, assistantCreatorId, botId]
  )

  const markClosed = (id: string): void => {
    setClosed(previous => new Set(previous).add(id))
  }
  const channel = useRef<BroadcastChannel | null>(null)
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined
    const opened = new BroadcastChannel(QUESTION_CHANNEL)
    channel.current = opened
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
  const finish = (question: AskedQuestion, type: Closed['type']): void => {
    markClosed(question.questionId)
    channel.current?.postMessage({ type, id: question.questionId })
  }

  const now = Math.max(Date.now(), clockFloor)
  const nextClose = Math.min(
    ...questions.map(question => question.closesAt).filter(at => at > now)
  )
  useEffect(() => {
    if (!Number.isFinite(nextClose)) return undefined
    const timer = setTimeout(
      () => {
        setClockFloor(nextClose)
      },
      Math.max(0, nextClose - Date.now())
    )
    return () => {
      clearTimeout(timer)
    }
  }, [nextClose])

  const wanted =
    callRoomId !== null || isRinging || !popups || dismissed === undefined
      ? []
      : questions.filter(
          question =>
            !closed.has(question.questionId) &&
            !dismissed.has(question.questionId) &&
            now < question.closesAt &&
            pathname !== `/rooms/${encodeURIComponent(question.roomId)}` &&
            pathname !== `/embed/rooms/${encodeURIComponent(question.roomId)}`
        )
  const held = useHeldQuestions(wanted.map(question => question.questionId))
  const shown = wanted.filter(question => held.has(question.questionId))

  const dismiss = (
    question: AskedQuestion,
    input: 'pointer' | 'keyboard'
  ): void => {
    app.tracking.analytics.track({
      name: 'assistant_question_dismissed',
      roomId: question.roomId,
      input,
      kind: questionKind(question)
    })
    void app.assistant
      .dismissQuestion(question.questionId, question.closesAt)
      .then(result => {
        if (!result.ok) {
          setClosed(previous => {
            const next = new Set(previous)
            next.delete(question.questionId)
            return next
          })
          setCloseFailed(previous => new Set(previous).add(question.questionId))
        }
        return queryClient.invalidateQueries({
          queryKey: chatKeys.dismissedQuestions(accountKey)
        })
      })
    finish(question, 'dismissed')
  }
  const frontId = shown[0]?.questionId
  const stack = useRef<HTMLDivElement>(null)
  const refocus = useRef(false)
  useEffect(() => {
    if (!refocus.current) return
    refocus.current = false
    stack.current
      ?.querySelector<HTMLElement>(
        '[data-testid="assistant-question-card"] button'
      )
      ?.focus()
  }, [frontId])

  const frontTitle = shown[0]?.title ?? t('assistant.questionCard.from')
  const announcement =
    frontId === undefined
      ? ''
      : showText
        ? `${t('assistant.questionCard.label')}: ${frontTitle}`
        : t('assistant.questionCard.generic')
  const liveRegion = <LiveAnnouncement text={announcement} />

  if (shown.length === 0) return liveRegion
  const cards = shown.slice(0, STACK_DEPTH)
  return (
    <>
      {liveRegion}
      <OverlayPortal>
        <AssistantQuestionStack
          ref={stack}
          moreCount={shown.length - cards.length}
          moreLabel={t('assistant.questionCard.more', {
            smart_count: shown.length - cards.length
          })}
        >
          {cards.map((question, depth) => (
            <QuestionCard
              key={question.questionId}
              question={question}
              depth={depth}
              isEmbedded={isEmbedded}
              showText={showText}
              closeFailed={closeFailed.has(question.questionId)}
              onDismiss={() => {
                dismiss(question, 'pointer')
              }}
              onEscape={() => {
                dismiss(question, 'keyboard')
              }}
              onClosedWithFocus={() => {
                refocus.current = true
              }}
              onFinish={type => {
                finish(question, type)
              }}
            />
          ))}
        </AssistantQuestionStack>
      </OverlayPortal>
    </>
  )
}

function QuestionCard({
  question,
  depth,
  isEmbedded,
  showText,
  closeFailed,
  onDismiss,
  onEscape,
  onClosedWithFocus,
  onFinish
}: {
  question: AskedQuestion
  depth: number
  isEmbedded: boolean
  showText: boolean
  closeFailed: boolean
  onDismiss: () => void
  onEscape: () => void
  onClosedWithFocus: () => void
  onFinish: (type: Closed['type']) => void
}): ReactElement {
  const { t, lang } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const navigate = useNavigate()
  const [isSending, setIsSending] = useState(false)
  const [failed, setFailed] = useState(false)
  const { data: rooms = [] } = useQuery(roomListQuery(app, accountKey))

  useEffect(() => {
    app.tracking.analytics.track({
      name: 'assistant_question_shown',
      roomId: question.roomId,
      kind: questionKind(question)
    })
    // Once per question
  }, [])

  const { meeting } = question
  const meetingRoomId = meeting?.roomId
  const { data: members = [] } = useQuery({
    ...membersQuery(app, accountKey, meetingRoomId ?? ''),
    enabled: meetingRoomId !== undefined && showText
  })
  const withIds = (meeting?.withIds ?? []).filter(id => id !== userId)
  const persons = useQueries({
    queries: withIds.map(id => ({
      ...personQuery(app, accountKey, id),
      enabled: showText
    }))
  })
  const names = withIds.flatMap((id, index) => {
    const name =
      members.find(member => member.userId === id)?.name ??
      persons[index]?.data?.displayName
    return name ? [name] : []
  })

  const answer = (choice: YesOrNo): void => {
    setIsSending(true)
    setFailed(false)
    void (async () => {
      const result = await answerOnce(
        question,
        () =>
          app.messages.sendMessage(
            question.roomId,
            answerWord(choice, findPreferredLanguage(lang)),
            { input: 'pointer' }
          ),
        userId
      )
      if (result.ok) {
        app.tracking.analytics.track({
          name: 'assistant_question_answered',
          roomId: question.roomId,
          answer: choice,
          input: 'pointer',
          surface: 'card',
          kind: questionKind(question)
        })
      }
      if (result.ok || result.error === 'already_answered') {
        onFinish('answered')
        return
      }
      setIsSending(false)
      setFailed(true)
    })().catch(() => {
      setIsSending(false)
      setFailed(true)
    })
  }

  const open = (): void => {
    app.tracking.analytics.track({
      name: 'assistant_question_opened',
      roomId: question.roomId,
      input: 'pointer',
      kind: questionKind(question)
    })
    onFinish('dismissed')
    const path = `/rooms/${encodeURIComponent(question.roomId)}`
    if (isEmbedded) window.open(path, '_blank', 'noopener')
    else void navigate(path)
  }

  const roomName = rooms.find(entry => entry.room.id === meeting?.roomId)?.room
    .name
  const when = meeting
    ? describeMeetingTime(meeting.startTs, meeting.endTs, Date.now(), lang)
    : null
  const context = [describePeople(names, withIds.length) || roomName, when]
    .filter(Boolean)
    .join(' · ')

  return (
    <AssistantQuestionCard
      label={t('assistant.questionCard.label')}
      {...(showText && context ? { context } : {})}
      title={
        showText
          ? (question.title ?? t('assistant.questionCard.from'))
          : t('assistant.questionCard.generic')
      }
      {...(showText ? { body: question.text, onAnswer: answer } : {})}
      yesLabel={t('assistant.answerYes')}
      noLabel={t('assistant.answerNo')}
      openLabel={
        isEmbedded
          ? t('assistant.questionCard.openInChat')
          : t('assistant.questionCard.open')
      }
      closeLabel={t('common.close')}
      moreLabel={t('assistant.questionCard.showMore')}
      lessLabel={t('assistant.questionCard.showLess')}
      onToggleText={isExpanded => {
        app.tracking.analytics.track({
          name: 'assistant_question_text_toggled',
          roomId: question.roomId,
          isExpanded
        })
      }}
      {...(failed || closeFailed
        ? {
            failureText: failed
              ? t('assistant.answerNotSent')
              : t('assistant.questionCard.closeFailed')
          }
        : {})}
      isDisabled={isSending}
      depth={depth}
      onOpen={open}
      onClose={onDismiss}
      onEscape={onEscape}
      onClosedWithFocus={onClosedWithFocus}
    />
  )
}
