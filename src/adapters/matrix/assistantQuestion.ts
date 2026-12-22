import { type MatrixEvent } from 'matrix-js-sdk'

import {
  type AssistantQuestion,
  type QuestionMeeting
} from '@/domain/assistantQuestion'
import { QUESTION_KEY } from '@/domain/extensions'
import { isRecord, readText, readTexts } from '@/domain/json'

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
