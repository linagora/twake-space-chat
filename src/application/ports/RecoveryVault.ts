import { type Result } from '@/domain/result'

/**
 * Where the recovery key of the user is kept for them, so that a new device
 * unlocks itself: the ToM server, as Twake Chat does (DECISION.md D14).
 * Absent when the homeserver has no ToM server.
 */
export interface RecoveryVault {
  /** Null when the vault holds no key, or cannot be reached. */
  fetchRecoveryKey(): Promise<string | null>
  saveRecoveryKey(recoveryKey: string): Promise<Result<'request_failed'>>
}
