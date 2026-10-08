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
  /** Epoch milliseconds: the buttons go away then. */
  closesAt: number
  /** An answer of the user is on its way: the buttons wait for it. */
  isAnswering: boolean
  /** The answer of the user that failed to go out, to send again; or null. */
  failedAnswerId: string | null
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

const ANSWER_TEXTS = new Set(['oui', 'non', 'yes', 'no'])

function isAnswer(message: Message): boolean {
  return ANSWER_TEXTS.has(message.text.trim().toLowerCase())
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
  let isAnswering = false
  let failedAnswerId: string | null = null
  for (const message of [...messages].reverse()) {
    if (message.isOwn) {
      // A message that did not go out was not written in the room
      if (message.sendStatus === 'sent') return null
      if (message.sendStatus === 'sending') isAnswering = true
      else if (failedAnswerId === null && isAnswer(message))
        failedAnswerId = message.id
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
          ? { messageId: message.id, closesAt, isAnswering, failedAnswerId }
          : null
      }
    }
  }
  return null
}
