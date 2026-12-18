import { CALL_LINE_TYPE } from './extensions'
import { isRecord } from './json'

export { CALL_LINE_TYPE }

export interface CallLine {
  direction: 'incoming' | 'outgoing'
  isVideo: boolean
  outcome: 'answered' | 'missed' | 'canceled' | 'ongoing' | 'ended'
  isQuiet?: true
  durationMs?: number
}

const isDate = (value: unknown): value is number => typeof value === 'number'

export function toCallLine(content: unknown, isOwn: boolean): CallLine | null {
  if (!isRecord(content)) return null
  const { intent, answered_ts: answeredAt, ended_ts: endedAt } = content
  if (intent !== 'video' && intent !== 'audio') return null
  if (!isDate(endedAt)) return null
  const direction = isOwn ? 'outgoing' : 'incoming'
  const isVideo = intent === 'video'
  if (answeredAt === undefined) {
    return { direction, isVideo, outcome: isOwn ? 'canceled' : 'missed' }
  }
  if (!isDate(answeredAt) || answeredAt > endedAt) return null
  return {
    direction,
    isVideo,
    outcome: 'answered',
    durationMs: endedAt - answeredAt
  }
}
