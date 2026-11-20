import { type Result } from '@/domain/result'
import { type StatusPreset } from '@/domain/text'

export type SaveStatusError = 'request_failed'

/** Whether a person is online, and when they were last active (absolute). */
export interface PresenceState {
  isOnline: boolean
  /** Presence `unavailable`: away, not offline. */
  isAway: boolean
  lastActiveAt: number | null
}

export type StatusListener = (
  userId: string,
  status: string | null,
  presence: PresenceState
) => void

/**
 * The status a person writes about themself (D54): one line of text. First
 * read where the person is shown, then kept live by `subscribe` (sliding
 * sync carries no presence). The online state comes apart, through `fetchPresence`.
 */
export interface Presence {
  /** Their status; null when they wrote none, or the server hides it. */
  fetchStatus(userId: string): Promise<string | null>
  /** Online state and last activity; null when the server hides them. */
  fetchPresence(userId: string): Promise<PresenceState | null>
  /**
   * Calls the listener when the status or the online state of someone shown
   * changes; reads them again, and keeps the user online, while
   * someone listens and the tab is visible. Returns the unsubscribe.
   */
  subscribe(listener: StatusListener): () => void
  /**
   * The person is on screen: read again while one screen shows them, in
   * any tab (8 people at most, once a minute). `priority`, for the person
   * the user looks at (header, profile), reads them every 15 s with the
   * focus and keeps them among the 8. Returns the unshow.
   */
  subscribeShown(userId: string, options?: { priority?: boolean }): () => void
  /**
   * A tab has the focus: the priority people shown are read every 15 s
   * while one has, every minute otherwise. Returns the blur.
   */
  subscribeFocus(): () => void
  /**
   * The status of the user; null clears it. The preset, when given, is kept
   * from now on (presence `online`, `unavailable` or `offline`), else the
   * last one.
   */
  saveStatus(
    text: string | null,
    preset?: StatusPreset
  ): Promise<Result<SaveStatusError>>
  /** Only the preset of the user changes: the status text stays. */
  savePreset(preset: StatusPreset): Promise<Result<SaveStatusError>>
}
