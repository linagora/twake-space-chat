import { CALL_LINE_TYPE } from '@/domain/extensions'

interface Outgoing {
  ringId: string
  intent: 'video' | 'audio'
  startedAt: number
  answeredAt?: number
}

/**
 * The calls this user rings, one per room: what the call event they write at
 * the end says (`app.twake.chat.call`). Written by the caller's leave only: a
 * caller who closes the tab writes nothing (no line for that call).
 */
export class OutgoingCalls {
  readonly #calls = new Map<string, Outgoing>()

  start(roomId: string, call: Outgoing): void {
    this.#calls.set(roomId, call)
  }

  /** This user rings a call in the room now. */
  has(roomId: string): boolean {
    return this.#calls.has(roomId)
  }

  /** Someone else is in the call: the first time counts. */
  answer(roomId: string, at: number): void {
    const call = this.#calls.get(roomId)
    if (call && call.answeredAt === undefined) call.answeredAt = at
  }

  /** The call ends once: its event, null when none is rung or already ended. */
  end(
    roomId: string,
    at: number
  ): { type: string; content: Record<string, unknown> } | null {
    const call = this.#calls.get(roomId)
    if (!call) return null
    this.#calls.delete(roomId)
    return {
      type: CALL_LINE_TYPE,
      content: {
        intent: call.intent,
        started_ts: call.startedAt,
        ...(call.answeredAt === undefined
          ? {}
          : { answered_ts: call.answeredAt }),
        ended_ts: at,
        'm.relates_to': { rel_type: 'm.reference', event_id: call.ringId }
      }
    }
  }
}
