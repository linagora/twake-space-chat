import { type Result } from '@/domain/result'

export type SaveStatusError = 'request_failed'

export type StatusListener = (userId: string, status: string | null) => void

/**
 * The status a person writes about themself (D54): one line of text. First
 * read where the person is shown, then kept live by `subscribe` (sliding
 * sync carries no presence). The online state is not part of it.
 */
export interface Presence {
  /** Their status; null when they wrote none, or the server hides it. */
  fetchStatus(userId: string): Promise<string | null>
  /**
   * Calls the listener at each status change; runs a presence-only sync
   * while someone listens and the tab is visible. Returns the unsubscribe.
   */
  subscribe(listener: StatusListener): () => void
  /** The status of the user; null clears it. */
  saveStatus(text: string | null): Promise<Result<SaveStatusError>>
}
