import { type MatrixEvent } from 'matrix-js-sdk'

import { type AssistantQuestion } from '@/domain/assistantQuestion'
import { isRecord, readText } from '@/domain/json'

/** Where the harness of the assistant marks a yes/no question. */
const QUESTION_KEY = 'app.twake.assistant.question'

/**
 * The yes/no question a message marks in its content, `{ id, expires_ts }`
 * (epoch milliseconds); null without a mark, or a broken one.
 */
export function readAssistantQuestion(
  event: MatrixEvent
): AssistantQuestion | null {
  const mark: unknown = event.getContent()[QUESTION_KEY]
  if (!isRecord(mark)) return null
  const id = readText(mark, 'id')
  const expiresAt = mark.expires_ts
  return id !== null &&
    typeof expiresAt === 'number' &&
    Number.isFinite(expiresAt)
    ? { id, expiresAt }
    : null
}
