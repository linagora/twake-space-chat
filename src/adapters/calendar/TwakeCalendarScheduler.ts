import {
  ShownIntent,
  type WorkplaceStack
} from '@/adapters/drive/WorkplaceStack'
import {
  type MeetingAnswer,
  type MeetingDraft,
  type MeetingPartstat,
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
 * twake-calendar-frontend, « Cozy-stack intents »). The answer of an
 * invited reader opens the event, a second intent (OPEN, data `{ uid,
 * partstat, expected: { title, start } }`, the event the card shows: Calendar
 * answers at once only when the one it finds is that), which gives back `{ partstat }` or null; a stack or a
 * Calendar without it refuses it. A third, PICK (no data), shows the events
 * of the user and gives back the one chosen as CREATE does, with its recurrence.
 */
export class TwakeCalendarScheduler implements MeetingScheduler {
  readonly #stack: WorkplaceStack
  readonly #intent: ShownIntent
  readonly #event: ShownIntent
  readonly #pick: ShownIntent

  constructor(stack: WorkplaceStack) {
    this.#stack = stack
    this.#intent = new ShownIntent(stack, DOCTYPE, READY_TIMEOUT_MS)
    this.#event = new ShownIntent(stack, DOCTYPE, READY_TIMEOUT_MS, 'OPEN')
    this.#pick = new ShownIntent(stack, DOCTYPE, READY_TIMEOUT_MS, 'PICK')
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

  async pickEvent(
    container: HTMLElement,
    events: MeetingScheduleEvents
  ): Promise<CreatedMeeting | null> {
    return readCreatedMeeting(await this.#pick.start(container, {}, events))
  }

  async openEvent(
    container: HTMLElement,
    request: {
      uid: string
      partstat: MeetingAnswer
      title: string
      start: string
    },
    events: MeetingScheduleEvents
  ): Promise<MeetingPartstat | null> {
    const { uid, partstat, title, start } = request
    const result = await this.#event.start(
      container,
      { uid, partstat, expected: { title, start } },
      events
    )
    return readPartstat(result)
  }

  /** One dialog at a time: whichever of the three is shown goes. */
  stop(): void {
    this.#intent.stop()
    this.#event.stop()
    this.#pick.stop()
  }
}

const DOCTYPE = 'io.cozy.calendar.events'

const PARTSTATS: readonly MeetingPartstat[] = [
  'ACCEPTED',
  'DECLINED',
  'TENTATIVE'
]

/** The answer of `{ partstat }`, read as untrusted; null for anything else. */
function readPartstat(result: unknown): MeetingPartstat | null {
  const partstat: unknown =
    typeof result === 'object' && result !== null
      ? (result as { partstat?: unknown }).partstat
      : null
  return PARTSTATS.find(known => known === partstat) ?? null
}
