import { CALL_LINE_TYPE } from '@/domain/extensions'

interface Outgoing {
  ringId: string
  intent: 'video' | 'audio'
  startedAt: number
  answeredAt?: number
}

export class OutgoingCalls {
  readonly #calls = new Map<string, Outgoing>()

  start(roomId: string, call: Outgoing): void {
    this.#calls.set(roomId, call)
  }

  has(roomId: string): boolean {
    return this.#calls.has(roomId)
  }

  answer(roomId: string, at: number): void {
    const call = this.#calls.get(roomId)
    if (call && call.answeredAt === undefined) call.answeredAt = at
  }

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
