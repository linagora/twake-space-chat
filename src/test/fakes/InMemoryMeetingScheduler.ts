import {
  type MeetingDraft,
  type MeetingScheduleEvents,
  type MeetingScheduler
} from '@/application/ports/MeetingScheduler'
import { type CreatedMeeting } from '@/domain/meeting'

/**
 * The form of Twake Calendar as the port shows it (Dxxx): what Chat asked
 * for, and Calendar's side played by the test, which says when it is ready,
 * hides the close button of Chat, saves the event, cancels or fails.
 */
export class InMemoryMeetingScheduler implements MeetingScheduler {
  /** Every form asked for: where it was shown and with whom. */
  readonly scheduled: { container: HTMLElement; draft: MeetingDraft }[] = []
  /** How many times Chat removed the form. */
  stopCount = 0
  #isSignedIn: boolean
  #events: MeetingScheduleEvents | null = null
  #resolve: (meeting: CreatedMeeting | null) => void = () => undefined
  #reject: (error: Error) => void = () => undefined

  constructor({ isSignedIn = true }: { isSignedIn?: boolean } = {}) {
    this.#isSignedIn = isSignedIn
  }

  isSignedIn(): boolean {
    return this.#isSignedIn
  }

  schedule(
    container: HTMLElement,
    draft: MeetingDraft,
    events: MeetingScheduleEvents
  ): Promise<CreatedMeeting | null> {
    this.scheduled.push({ container, draft })
    this.#events = events
    return new Promise((resolve, reject) => {
      this.#resolve = resolve
      this.#reject = reject
    })
  }

  stop(): void {
    this.stopCount += 1
  }

  /** Calendar shows its form (`readyToUse`). */
  ready(): void {
    this.#events?.onReady()
  }

  /** Calendar draws its own close button (`hideCross`). */
  hideCross(): void {
    this.#events?.onHideCross()
  }

  /** Calendar saved the event. */
  create(meeting: CreatedMeeting): void {
    this.#resolve(meeting)
  }

  /** Closed in Calendar without saving: null. */
  cancel(): void {
    this.#resolve(null)
  }

  /** Calendar failed: its session ended, the intent refused, or never ready. */
  fail(reason = 'not_ready'): void {
    this.#reject(new Error(reason))
  }
}
