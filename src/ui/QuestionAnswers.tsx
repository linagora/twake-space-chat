import { useState, type ReactElement } from 'react'

import {
  answerText,
  type OpenQuestion,
  type YesOrNo
} from '@/domain/assistantQuestion'
import { QuestionButtons } from '@/ds/QuestionButtons/QuestionButtons'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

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
  const { t, lang } = useI18n()
  const { app } = useChatApp()
  const [isSending, setIsSending] = useState(false)
  // An answer that failed before reaching the timeline: sent anew
  const [unsent, setUnsent] = useState<YesOrNo | null>(null)

  const send = async (answer: YesOrNo): Promise<void> => {
    setIsSending(true)
    setUnsent(null)
    const result = await app.sendMessage(roomId, answerText(answer, lang), {
      input: 'pointer'
    })
    setIsSending(false)
    if (!result.ok) setUnsent(answer)
  }

  // The answer the timeline kept as not sent goes again, not a second one
  const retry = async (): Promise<void> => {
    const { failedAnswerId } = question
    if (failedAnswerId === null) {
      if (unsent) await send(unsent)
      return
    }
    setIsSending(true)
    setUnsent(null)
    await app.retryMessage(roomId, failedAnswerId, 'pointer')
    setIsSending(false)
  }

  const isWaiting = isSending || question.isAnswering
  const hasFailed = question.failedAnswerId !== null || unsent !== null
  return (
    <QuestionButtons
      label={t('assistant.answersLabel')}
      yesLabel={t('assistant.answerYes')}
      noLabel={t('assistant.answerNo')}
      // A failed answer leaves its retry only: another would go as well
      isDisabled={isWaiting || hasFailed}
      failure={
        hasFailed && !isWaiting
          ? {
              text: t('assistant.answerNotSent'),
              retryLabel: t('common.retry'),
              onRetry: () => {
                void retry()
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
