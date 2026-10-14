import { type MatrixEvent } from 'matrix-js-sdk'

import {
  type AssistantQuestion,
  type QuestionMeeting
} from '@/domain/assistantQuestion'
import { isRecord, readText, readTexts } from '@/domain/json'

/** Where the harness of the assistant marks a yes/no question. */
const QUESTION_KEY = 'app.twake.assistant.question'

/**
 * The optional meeting of a mark (`kind: 'meeting'`, Dxxx): without
 * numeric `start_ts` and `end_ts` it is left out, the question stays valid.
 */
function readMeeting(mark: Record<string, unknown>): QuestionMeeting | null {
  const { start_ts: startTs, end_ts: endTs } = mark
  if (
    mark.kind !== 'meeting' ||
    typeof startTs !== 'number' ||
    typeof endTs !== 'number' ||
    !Number.isFinite(startTs) ||
    !Number.isFinite(endTs)
  )
    return null
  const roomId = readText(mark, 'room_id')
  return {
    ...(roomId === null ? {} : { roomId }),
    withIds: readTexts(mark, 'with'),
    startTs,
    endTs
  }
}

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
  if (
    id === null ||
    typeof expiresAt !== 'number' ||
    !Number.isFinite(expiresAt)
  )
    return 'malformed'
  const title = readText(mark, 'title')
  const meeting = readMeeting(mark)
  return {
    id,
    expiresAt,
    ...(title === null ? {} : { title }),
    ...(meeting === null ? {} : { meeting })
  }
}
