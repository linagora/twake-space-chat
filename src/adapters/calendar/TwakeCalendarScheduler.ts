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

export const READY_TIMEOUT_MS = 30_000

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

function readPartstat(result: unknown): MeetingPartstat | null {
  const partstat: unknown =
    typeof result === 'object' && result !== null
      ? (result as { partstat?: unknown }).partstat
      : null
  return PARTSTATS.find(known => known === partstat) ?? null
}
