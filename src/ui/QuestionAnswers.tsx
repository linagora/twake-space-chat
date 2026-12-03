import { useState, type ReactElement } from 'react'

import { findPreferredLanguage } from '@/app/languages'
import { questionKind, type OpenQuestion } from '@/domain/assistantQuestion'
import { QuestionButtons } from '@/ds/QuestionButtons/QuestionButtons'

import { answerOnce } from './answerGuard'
import { answerWord, type YesOrNo } from './answerWords'
import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/**
 * Where the answer the buttons sent is. Sent, it waits until it closes the
 * question. Failed: `unsentId` is the message the timeline keeps, that the
 * retry sends again; null when it keeps none.
 */
type Answering =
  | { step: 'idle' }
  | { step: 'sending' }
  | { step: 'failed'; answer: YesOrNo; unsentId: string | null }

/**
 * « Oui » and « Non » under the open question of the assistant of the user,
 * or of the creator: a click sends the answer as the user would type it, so
 * encrypted as any message of the room.
 */
export function QuestionAnswers({
  roomId,
  question
}: {
  roomId: string
  question: OpenQuestion
}): ReactElement {
  return (
    <AnswerButtons
      key={question.questionId}
      roomId={roomId}
      question={question}
    />
  )
}

/** `answerOnce`, then `onSent` when the answer went out. */
async function answerAndTrack<R extends { ok: boolean }>(
  question: OpenQuestion,
  sendAnswer: () => Promise<R>,
  userId: string,
  onSent: () => void
): ReturnType<typeof answerOnce<R>> {
  const result = await answerOnce(question, sendAnswer, userId)
  if (result.ok) onSent()
  return result
}

function AnswerButtons({
  roomId,
  question
}: {
  roomId: string
  question: OpenQuestion
}): ReactElement {
  const { t, lang } = useI18n()
  const { app, userId } = useChatApp()
  const [answering, setAnswering] = useState<Answering>({ step: 'idle' })

  const trackAnswered = (answer: YesOrNo): void => {
    app.tracking.analytics.track({
      name: 'assistant_question_answered',
      roomId,
      answer,
      input: 'pointer',
      surface: 'inline',
      kind: questionKind(question)
    })
  }

  const send = async (answer: YesOrNo): Promise<void> => {
    setAnswering({ step: 'sending' })
    const text = answerWord(answer, findPreferredLanguage(lang))
    // Another tab sent it: the timeline closes the question
    const result = await answerAndTrack(
      question,
      () => app.messages.sendMessage(roomId, text, { input: 'pointer' }),
      userId,
      () => {
        trackAnswered(answer)
      }
    )
    if (!result.ok && result.error !== 'already_answered') {
      setAnswering({
        step: 'failed',
        answer,
        unsentId: result.unsentId ?? null
      })
    }
  }

  // The message the timeline keeps goes again, not a second answer
  const retry = async (
    answer: YesOrNo,
    unsentId: string | null
  ): Promise<void> => {
    if (unsentId === null) {
      await send(answer)
      return
    }
    setAnswering({ step: 'sending' })
    const result = await answerAndTrack(
      question,
      () => app.messages.retryMessage(roomId, unsentId, 'pointer'),
      userId,
      () => {
        trackAnswered(answer)
      }
    )
    if (result.ok || result.error === 'already_answered') return
    setAnswering(
      // Sent or dropped from the timeline meanwhile: the buttons are free
      result.error === 'room_not_found'
        ? { step: 'idle' }
        : { step: 'failed', answer, unsentId }
    )
  }

  return (
    <QuestionButtons
      label={t('assistant.answersLabel')}
      yesLabel={t('assistant.answerYes')}
      noLabel={t('assistant.answerNo')}
      // A failed answer leaves its retry only: another would go as well
      isDisabled={answering.step !== 'idle'}
      failure={
        answering.step === 'failed'
          ? {
              text: t('assistant.answerNotSent'),
              retryLabel: t('common.retry'),
              onRetry: () => {
                void retry(answering.answer, answering.unsentId)
              }
            }
          : null
      }
      onAnswer={answer => {
        void send(answer)
      }}
    />
  )
}
