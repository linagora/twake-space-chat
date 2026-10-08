import { type Message } from './message'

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
}

/** The question of a room that buttons answer. */
export interface OpenQuestion {
  /** The message that asks it. */
  messageId: string
  /** The id the asker gave it: another question starts the buttons anew. */
  questionId: string
  /** Epoch milliseconds: the buttons go away then. */
  closesAt: number
}

/** Buttons answer a question for 24 h at most, whatever it says. */
const QUESTION_MAX_AGE_MS = 24 * 60 * 60 * 1000

/** What a button answers. */
export type YesOrNo = 'yes' | 'no'

/**
 * What the user types to answer, in the language of the app: « oui » and
 * « non » in French, « yes » and « no » in any other.
 */
export function answerText(answer: YesOrNo, language: string): string {
  if (language === 'fr') return answer === 'yes' ? 'oui' : 'non'
  return answer
}

/**
 * The open question of a room, among its messages (oldest first): the
 * newest one marked by one of `askerIds`, until the user writes after it,
 * it expires or 24 h went by. The messages of anybody else change nothing.
 */
export function findOpenQuestion(
  messages: readonly Message[],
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
        return now < closesAt
          ? { messageId: message.id, questionId: question.id, closesAt }
          : null
      }
    }
  }
  return null
}
