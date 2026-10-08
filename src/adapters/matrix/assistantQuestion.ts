import { type MatrixEvent } from 'matrix-js-sdk'

import { type AssistantQuestion } from '@/domain/assistantQuestion'
import { isRecord, readText } from '@/domain/json'

/** Where the harness of the assistant marks a yes/no question. */
const QUESTION_KEY = 'app.twake.assistant.question'

/**
 * The yes/no question a message marks in its content, `{ id, expires_ts }`
 * (epoch milliseconds); `malformed` for a mark that cannot be read, null
 * without a mark.
 */
export function readAssistantQuestion(
  event: MatrixEvent
): AssistantQuestion | 'malformed' | null {
  const mark: unknown = event.getContent()[QUESTION_KEY]
  if (mark === undefined) return null
  if (!isRecord(mark)) return 'malformed'
  const id = readText(mark, 'id')
  const expiresAt = mark.expires_ts
  return id !== null &&
    typeof expiresAt === 'number' &&
    Number.isFinite(expiresAt)
    ? { id, expiresAt }
    : 'malformed'
}
