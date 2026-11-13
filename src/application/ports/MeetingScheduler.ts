import { type CreatedMeeting } from '@/domain/meeting'

/** A new event the form of Twake Calendar opens with (D672). */
export interface MeetingDraft {
  attendees: readonly string[]
}

export interface MeetingScheduleEvents {
  /** Calendar shows its form: only its own close ends it now. */
  onReady: () => void
  /** Calendar draws its own close button: the dialog hides its own. */
  onHideCross: () => void
}

/**
 * The form of Twake Calendar for a new event, a Cozy intent (CREATE
 * io.cozy.calendar.events) shown in a dialog of Chat, as the composer of
 * Twake Mail (D65).
 */
export interface MeetingScheduler {
  /** Signed in to the Twake SSO in this page: the stack takes its token. */
  isSignedIn: () => boolean
  /**
   * Signs in to the Twake SSO as the Drive picker does: the hidden frame,
   * then a popup. Call it within the click, before any await, or the browser
   * blocks the popup. Rejects when the popup is blocked or closed.
   */
  signIn: () => Promise<void>
  /**
   * Shows the form in `container`, with `draft`. The event created, or null
   * when closed without saving or stopped; rejects when Calendar cannot show
   * its form, or has not in 30 s.
   */
  schedule: (
    container: HTMLElement,
    draft: MeetingDraft,
    events: MeetingScheduleEvents
  ) => Promise<CreatedMeeting | null>
  /** Removes the form shown, if any; its promise gives null. */
  stop: () => void
}
