import { type Message } from './message'
import { type ThreadSummary } from './thread'

/**
 * A yes/no question that the assistant of the user, or the creator of the
 * platform, marks in its message: a typed « oui » or « non » (« yes »,
 * « no ») answers it.
 */
export interface AssistantQuestion {
  /** Given by the asker. */
  id: string
  /** Epoch milliseconds: no answer is taken after it. */
  expiresAt: number
  /** Optional, from the harness: the title the card shows in bold. */
  title?: string
  /** Optional, from the harness: the meeting the question is about. */
  meeting?: QuestionMeeting
}

/** The meeting a question proposes (`kind: 'meeting'`), all optional on the wire but its times. */
export interface QuestionMeeting {
  /** The room the meeting was talked about in. */
  roomId?: string
  /** Matrix ids of the other people. */
  withIds: readonly string[]
  /** Epoch milliseconds. */
  startTs: number
  endTs: number
}

/** The question of a room that buttons answer. */
export interface OpenQuestion {
  /** The message that asks it. */
  messageId: string
  /** The id the asker gave it: another question starts the buttons anew. */
  questionId: string
  /** Epoch milliseconds: the buttons go away then. */
  closesAt: number
  /** What the asker wrote, the body of the card. */
  text: string
  /** Epoch milliseconds: the newest question comes first on the card stack. */
  sentAt: number
  title?: string
  meeting?: QuestionMeeting
}

/** A suggestion of a meeting, or any other question of the assistant. */
export type QuestionKind = 'meeting' | 'other'

export const questionKind = (question: {
  meeting?: QuestionMeeting
}): QuestionKind => (question.meeting ? 'meeting' : 'other')

/** Buttons answer a question for 24 h at most, whatever it says. */
const QUESTION_MAX_AGE_MS = 24 * 60 * 60 * 1000

/**
 * The open question of a room, among its messages (oldest first): the
 * newest one marked by one of `askerIds`, until the user writes after it,
 * in the room or in any of its `threads`, it expires or 24 h went by. The
 * messages of anybody else change nothing.
 */
export function findOpenQuestion(
  messages: readonly Message[],
  threads: readonly ThreadSummary[],
  askerIds: readonly string[],
  now: number
): OpenQuestion | null {
  for (const message of [...messages].reverse()) {
    if (message.isOwn) {
      // A message on its way, or that failed, is not in the room yet
      if (message.sendStatus === 'sent') return null
    } else if (askerIds.includes(message.senderId)) {
      const { question } = message
      // It may ask a newer question: an answer would go to the wrong one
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
        // The harness takes a reply in a thread as one in the room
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
