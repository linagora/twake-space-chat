import { type Message } from './message'
import { type ThreadSummary } from './thread'

export interface AssistantQuestion {
  id: string
  expiresAt: number
  title?: string
  meeting?: QuestionMeeting
}

export interface QuestionMeeting {
  roomId?: string
  withIds: readonly string[]
  startTs: number
  endTs: number
}

export interface OpenQuestion {
  messageId: string
  questionId: string
  closesAt: number
  text: string
  sentAt: number
  title?: string
  meeting?: QuestionMeeting
}

export type QuestionKind = 'meeting' | 'other'

export const questionKind = (question: {
  meeting?: QuestionMeeting
}): QuestionKind => (question.meeting ? 'meeting' : 'other')

const QUESTION_MAX_AGE_MS = 24 * 60 * 60 * 1000

export function findOpenQuestion(
  messages: readonly Message[],
  threads: readonly ThreadSummary[],
  askerIds: readonly string[],
  now: number
): OpenQuestion | null {
  for (const message of [...messages].reverse()) {
    if (message.isOwn) {
      if (message.sendStatus === 'sent') return null
    } else if (askerIds.includes(message.senderId)) {
      const { question } = message
      if (
        question === 'malformed' ||
        message.undecryptable ||
        message.notice === 'deleted'
      )
        return null
      if (question) {
        const closesAt = Math.min(
          question.expiresAt,
          message.sentAt + QUESTION_MAX_AGE_MS
        )
        const isRepliedInThread = threads.some(
          thread => (thread.lastOwnReplyAt ?? 0) > message.sentAt
        )
        return now < closesAt && !isRepliedInThread
          ? {
              messageId: message.id,
              questionId: question.id,
              closesAt,
              text: message.text,
              sentAt: message.sentAt,
              ...(question.title === undefined
                ? {}
                : { title: question.title }),
              ...(question.meeting === undefined
                ? {}
                : { meeting: question.meeting })
            }
          : null
      }
    }
  }
  return null
}
