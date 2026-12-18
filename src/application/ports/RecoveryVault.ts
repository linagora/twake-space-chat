import { type Result } from '@/domain/result'

export type SaveRecoveryKeyError = 'already_kept' | 'request_failed'

export interface RecoveryVault {
  fetchRecoveryKey(): Promise<string | null>
  saveRecoveryKey(recoveryKey: string): Promise<Result<SaveRecoveryKeyError>>
  deleteRecoveryKey(): Promise<void>
}
