import { type Result } from '@/domain/result'

/**
 * Where the recovery key of the user is kept for them, so that a new device
 * unlocks itself: the ToM server, as Twake Chat does (DECISION.md D14).
 * Absent when the homeserver has no ToM server.
 */
/** `already_kept`: the vault keeps a key already; it is never replaced. */
export type SaveRecoveryKeyError = 'already_kept' | 'request_failed'

export interface RecoveryVault {
  /** Null when the vault holds no key; throws when it cannot answer. */
  fetchRecoveryKey(): Promise<string | null>
  saveRecoveryKey(recoveryKey: string): Promise<Result<SaveRecoveryKeyError>>
  /** Lets go of a key that opens nothing (a setup that failed). Best effort. */
  deleteRecoveryKey(): Promise<void>
}
