import { type CreatedMeeting } from '@/domain/meeting'

/** A new event the form of Twake Calendar opens with (D672). */
export interface MeetingDraft {
  attendees: readonly string[]
}

/** What a reader answers from the card of a meeting: « Yes » or « No ». */
export type MeetingAnswer = 'ACCEPTED' | 'DECLINED'

/** The answer of the user to an event, as Calendar gives it back (RFC 5545). */
export type MeetingPartstat = MeetingAnswer | 'TENTATIVE'

export interface MeetingScheduleEvents {
  /** Calendar shows its form: only its own close ends it now. */
  onReady: () => void
  /** Calendar draws its own close button: the dialog hides its own. */
  onHideCross: () => void
}

/**
 * The form of Twake Calendar for a new event, a Cozy intent (CREATE
 * io.cozy.calendar.events) shown in a dialog of Chat, as the composer of
 * Twake Mail (D65); and an event, to answer it (OPEN).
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
  /**
   * Shows the list of the events of the user in `container` (PICK
   * io.cozy.calendar.events, no data). The event chosen, a series with its
   * recurrence; null when closed without choosing or stopped; rejects when
   * Calendar cannot show it (a stack without PICK), or has not in 30 s.
   */
  pickEvent: (
    container: HTMLElement,
    events: MeetingScheduleEvents
  ) => Promise<CreatedMeeting | null>
  /**
   * Shows the event `uid` in `container` (OPEN io.cozy.calendar.events),
   * which sends `partstat` first and shows every reply. `title` and `start`
   * are what the card shows: Calendar sends the answer at once only when the
   * event it finds is that one, else shows it to confirm (the uid comes from
   * a message any member writes). The answer of the
   * user when it closes, or null (none, or stopped); rejects when Calendar
   * cannot show it (no OPEN intent), or has not in 30 s.
   */
  openEvent: (
    container: HTMLElement,
    request: {
      uid: string
      partstat: MeetingAnswer
      title: string
      start: string
    },
    events: MeetingScheduleEvents
  ) => Promise<MeetingPartstat | null>
  /** Removes the form or the event shown, if any; its promise gives null. */
  stop: () => void
}
