import {
  type CreatedTask,
  type TaskCreateEvents,
  type TaskCreator,
  type TaskDraft
} from '@/application/ports/TaskCreator'

/**
 * How a sign-in to the Twake SSO ends: signed in; refused (popup blocked or
 * closed); or done without a session.
 */
export type TaskSignInOutcome = 'signsIn' | 'fails' | 'staysSignedOut'

/**
 * The form of Twake Tasks as the port shows it: what Chat asked for, and the
 * side of Tasks played by the test, which says when it is ready, hides the
 * close button of Chat, saves the task, cancels or fails.
 */
export class InMemoryTaskCreator implements TaskCreator {
  /** Every form asked for: where it was shown and with what. */
  readonly asked: { container: HTMLElement; draft: TaskDraft }[] = []
  /** How many times Chat removed the form. */
  stopCount = 0
  /** How many times Chat asked for the sign-in. */
  signInCount = 0
  /** How the next sign-in ends; the test may change it between two clicks. */
  signInOutcome: TaskSignInOutcome
  #isSignedIn: boolean
  #events: TaskCreateEvents | null = null
  #resolve: (task: CreatedTask | null) => void = () => undefined
  #reject: (error: Error) => void = () => undefined

  constructor({
    isSignedIn = true,
    signIn = 'signsIn'
  }: { isSignedIn?: boolean; signIn?: TaskSignInOutcome } = {}) {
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

  create(
    container: HTMLElement,
    draft: TaskDraft,
    events: TaskCreateEvents
  ): Promise<CreatedTask | null> {
    this.asked.push({ container, draft })
    this.#events = events
    return new Promise((resolve, reject) => {
      this.#resolve = resolve
      this.#reject = reject
    })
  }

  stop(): void {
    this.stopCount += 1
  }

  /** Tasks shows its form (`readyToUse`). */
  ready(): void {
    this.#events?.onReady()
  }

  /** Tasks draws its own close button (`hideCross`). */
  hideCross(): void {
    this.#events?.onHideCross()
  }

  /** Tasks saved the task. */
  save(task: CreatedTask): void {
    this.#resolve(task)
  }

  /** Closed in Tasks without saving: null. */
  cancel(): void {
    this.#resolve(null)
  }

  /** Tasks failed: its session ended, the intent refused, or never ready. */
  fail(reason = 'not_ready'): void {
    this.#reject(new Error(reason))
  }
}
