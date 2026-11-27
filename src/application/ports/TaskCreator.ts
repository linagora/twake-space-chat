import { type CreatedTask, type TaskDraft } from '@/domain/task'

export type { CreatedTask, TaskDraft }

export interface TaskCreateEvents {
  /** Tasks shows its form: only its own close ends it now. */
  onReady: () => void
  /** Tasks draws its own close button: the dialog hides its own. */
  onHideCross: () => void
}

/**
 * The form of Twake Tasks for a new task, a Cozy intent (CREATE
 * io.cozy.tasks) shown in a dialog of Chat, as the composer of Twake Mail
 * (D65).
 */
export interface TaskCreator {
  /** Signed in to the Twake SSO in this page: the stack takes its token. */
  isSignedIn: () => boolean
  /**
   * Signs in to the Twake SSO as the Drive picker does: the hidden frame,
   * then a popup. Call it within the click, before any await, or the browser
   * blocks the popup. Rejects when the popup is blocked or closed.
   */
  signIn: () => Promise<void>
  /**
   * Shows the form in `container`, with `draft`. The task saved, or null
   * when closed without saving or stopped; rejects when Tasks cannot show
   * its form, or has not in 30 s.
   */
  create: (
    container: HTMLElement,
    draft: TaskDraft,
    events: TaskCreateEvents
  ) => Promise<CreatedTask | null>
  /** Removes the form shown, if any; its promise gives null. */
  stop: () => void
}
