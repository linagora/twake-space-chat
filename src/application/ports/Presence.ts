import { type Result } from '@/domain/result'
import { type StatusPreset } from '@/domain/text'

export type SaveStatusError = 'request_failed'

export interface PresenceState {
  isOnline: boolean
  isAway: boolean
  isDoNotDisturb: boolean
  lastActiveAt: number | null
}

export type StatusListener = (
  userId: string,
  status: string | null,
  presence: PresenceState
) => void

export interface Presence {
  fetchStatus(userId: string): Promise<string | null>
  fetchPresence(userId: string): Promise<PresenceState | null>
  subscribe(listener: StatusListener): () => void
  subscribeShown(userId: string, options?: { priority?: boolean }): () => void
  subscribeFocus(): () => void
  saveStatus(
    text: string | null,
    preset?: StatusPreset
  ): Promise<Result<SaveStatusError>>
  syncDoNotDisturb(isOn: boolean): Promise<void>
  savePreset(preset: StatusPreset): Promise<Result<SaveStatusError>>
}
