import {
  type MeetingAnswer,
  type MeetingDraft,
  type MeetingPartstat,
  type MeetingScheduleEvents,
  type MeetingScheduler
} from '@/application/ports/MeetingScheduler'
import { type CreatedMeeting } from '@/domain/meeting'

export type SignInOutcome = 'signsIn' | 'fails' | 'staysSignedOut'

export class InMemoryMeetingScheduler implements MeetingScheduler {
  readonly scheduled: { container: HTMLElement; draft: MeetingDraft }[] = []
  readonly picked: { container: HTMLElement }[] = []
  readonly opened: {
    container: HTMLElement
    uid: string
    partstat: MeetingAnswer
    title: string
    start: string
  }[] = []
  stopCount = 0
  signInCount = 0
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

  answer(partstat: MeetingPartstat | null): void {
    this.#answer(partstat)
  }

  ready(): void {
    this.#events?.onReady()
  }

  hideCross(): void {
    this.#events?.onHideCross()
  }

  create(meeting: CreatedMeeting): void {
    this.#resolve(meeting)
  }

  cancel(): void {
    this.#resolve(null)
  }

  fail(reason = 'not_ready'): void {
    this.#reject(new Error(reason))
  }
}
