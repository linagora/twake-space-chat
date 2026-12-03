import {
  type MeetingAnswer,
  type MeetingDraft,
  type MeetingPartstat,
  type MeetingScheduleEvents,
  type MeetingScheduler
} from '@/application/ports/MeetingScheduler'
import { type CreatedMeeting } from '@/domain/meeting'

/**
 * How a sign-in to the Twake SSO ends (Clément, 2026-11-11, « Se connecter
 * comme Drive »): signed in; refused (popup blocked or closed); or done
 * without a session.
 */
export type SignInOutcome = 'signsIn' | 'fails' | 'staysSignedOut'

/**
 * The form of Twake Calendar as the port shows it (D672): what Chat asked
 * for, and Calendar's side played by the test, which says when it is ready,
 * hides the close button of Chat, saves the event, cancels or fails.
 */
export class InMemoryMeetingScheduler implements MeetingScheduler {
  /** Every form asked for: where it was shown and with whom. */
  readonly scheduled: { container: HTMLElement; draft: MeetingDraft }[] = []
  /** Every list of the events of Calendar asked for (PICK): where it was shown. */
  readonly picked: { container: HTMLElement }[] = []
  /**
   * Every event opened for an answer: where, which event, which answer, and
   * the title and start the card showed (which Calendar checks before it
   * sends).
   */
  readonly opened: {
    container: HTMLElement
    uid: string
    partstat: MeetingAnswer
    title: string
    start: string
  }[] = []
  /** How many times Chat removed the form or the event. */
  stopCount = 0
  /** How many times Chat asked for the sign-in. */
  signInCount = 0
  /** How the next sign-in ends; the test may change it between two clicks. */
  signInOutcome: SignInOutcome
  #isSignedIn: boolean
  #events: MeetingScheduleEvents | null = null
  #resolve: (meeting: CreatedMeeting | null) => void = () => undefined
  #answer: (partstat: MeetingPartstat | null) => void = () => undefined
  #reject: (error: Error) => void = () => undefined

  constructor({
    isSignedIn = true,
    signIn = 'signsIn'
  }: { isSignedIn?: boolean; signIn?: SignInOutcome } = {}) {
    this.#isSignedIn = isSignedIn
    this.signInOutcome = signIn
  }

  isSignedIn(): boolean {
    return this.#isSignedIn
  }

  signIn(): Promise<void> {
    this.signInCount += 1
    if (this.signInOutcome === 'fails') {
      return Promise.reject(new Error('popup_blocked'))
    }
    if (this.signInOutcome === 'signsIn') this.#isSignedIn = true
    return Promise.resolve()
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

  /**
   * Calendar's list of events (PICK): `create` gives the event chosen,
   * `cancel` closes it without choosing, `fail` is a stack with no PICK.
   */
  pickEvent(
    container: HTMLElement,
    events: MeetingScheduleEvents
  ): Promise<CreatedMeeting | null> {
    this.picked.push({ container })
    this.#events = events
    return new Promise((resolve, reject) => {
      this.#resolve = resolve
      this.#reject = reject
    })
  }

  openEvent(
    container: HTMLElement,
    request: {
      uid: string
      partstat: MeetingAnswer
      title: string
      start: string
    },
    events: MeetingScheduleEvents
  ): Promise<MeetingPartstat | null> {
    this.opened.push({ container, ...request })
    this.#events = events
    return new Promise((resolve, reject) => {
      this.#answer = resolve
      this.#reject = reject
    })
  }

  stop(): void {
    this.stopCount += 1
  }

  /** Calendar closed the event, the user's answer then this one. */
  answer(partstat: MeetingPartstat | null): void {
    this.#answer(partstat)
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

  /**
   * Calendar failed: its session ended, the intent refused (a stack or a
   * Calendar without OPEN), or never ready.
   */
  fail(reason = 'not_ready'): void {
    this.#reject(new Error(reason))
  }
}
