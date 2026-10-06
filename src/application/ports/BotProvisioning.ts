import { type MyBot } from '@/domain/bot'

/**
 * The assistant of the user, provisioned by the ToM server (DECISION.md
 * D27): created on first call, the same one afterwards. Absent when the
 * homeserver has no ToM.
 */
export interface BotProvisioning {
  /** Null when ToM has no assistant to give (no endpoint, or an error). */
  fetchMyBot(): Promise<MyBot | null>
}
