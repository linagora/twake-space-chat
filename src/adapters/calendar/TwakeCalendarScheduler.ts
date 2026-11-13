import {
  ShownIntent,
  type WorkplaceStack
} from '@/adapters/drive/WorkplaceStack'
import {
  type MeetingDraft,
  type MeetingScheduleEvents,
  type MeetingScheduler
} from '@/application/ports/MeetingScheduler'
import { type CreatedMeeting, readCreatedMeeting } from '@/domain/meeting'

/**
 * How long Twake Calendar has to show its form (`readyToUse`): without the
 * `calendar.embedded-app-url` of the stack, or when its page fails, it
 * never does
 */
export const READY_TIMEOUT_MS = 30_000

/**
 * The form of Twake Calendar for a new event (D672), a Cozy intent (CREATE
 * io.cozy.calendar.events, data `{ attendees }`) that the stack of the
 * workplace sends to Calendar, as the composer of Twake Mail (D65).
 * Calendar gives back the event created, or null when the form was closed
 * without saving, and throws when it cannot serve it (README of
 * twake-calendar-frontend, « Cozy-stack intents »).
 */
export class TwakeCalendarScheduler implements MeetingScheduler {
  readonly #stack: WorkplaceStack
  readonly #intent: ShownIntent

  constructor(stack: WorkplaceStack) {
    this.#stack = stack
    this.#intent = new ShownIntent(
      stack,
      'io.cozy.calendar.events',
      READY_TIMEOUT_MS
    )
  }

  isSignedIn(): boolean {
    return this.#intent.isSignedIn()
  }

  signIn(): Promise<void> {
    return this.#stack.signIn()
  }

  async schedule(
    container: HTMLElement,
    draft: MeetingDraft,
    events: MeetingScheduleEvents
  ): Promise<CreatedMeeting | null> {
    const result = await this.#intent.start(
      container,
      { attendees: [...draft.attendees] },
      events
    )
    return readCreatedMeeting(result)
  }

  stop(): void {
    this.#intent.stop()
  }
}
