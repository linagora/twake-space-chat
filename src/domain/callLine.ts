import { CALL_LINE_TYPE } from './extensions'
import { isRecord } from './json'

export { CALL_LINE_TYPE }

/** A call as one line of the conversation, for one reader. */
export interface CallLine {
  /** Incoming for the one who was rung, outgoing for the caller. */
  direction: 'incoming' | 'outgoing'
  isVideo: boolean
  /**
   * Not answered: missed for the one rung, canceled for the caller. Ongoing:
   * the call of a call thread root still goes on (D806). Ended: a call
   * started without ringing, now over.
   */
  outcome: 'answered' | 'missed' | 'canceled' | 'ongoing' | 'ended'
  /** A call started without ringing: a card, no ring, never missed. */
  isQuiet?: true
  /** Answered calls only: from the answer to the end. */
  durationMs?: number
}

const isDate = (value: unknown): value is number => typeof value === 'number'

/** The line of a call event, for a reader; null for anything else. */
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
