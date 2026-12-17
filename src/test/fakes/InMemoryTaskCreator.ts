import {
  type CreatedTask,
  type TaskCreateEvents,
  type TaskCreator,
  type TaskDraft
} from '@/application/ports/TaskCreator'

export type TaskSignInOutcome = 'signsIn' | 'fails' | 'staysSignedOut'

export class InMemoryTaskCreator implements TaskCreator {
  readonly asked: { container: HTMLElement; draft: TaskDraft }[] = []
  stopCount = 0
  signInCount = 0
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

  ready(): void {
    this.#events?.onReady()
  }

  hideCross(): void {
    this.#events?.onHideCross()
  }

  save(task: CreatedTask): void {
    this.#resolve(task)
  }

  cancel(): void {
    this.#resolve(null)
  }

  fail(reason = 'not_ready'): void {
    this.#reject(new Error(reason))
  }
}
