import { type CalendarAvailability } from '@/application/ports/CalendarAvailability'
import { busyUntil } from '@/domain/busyBlock'

/** A calendar of busy blocks by address, that can be broken. */
export class InMemoryCalendarAvailability implements CalendarAvailability {
  readonly #busy = new Map<string, { start: number; end: number }[]>()
  #isBroken = false
  /** Every question asked: the addresses and the time. */
  readonly asked: { emails: readonly string[]; now: number }[] = []

  setBusy(
    email: string,
    blocks: readonly { start: number; end: number }[]
  ): void {
    this.#busy.set(email, [...blocks])
  }

  breakService(): void {
    this.#isBroken = true
  }

  busyUntil(
    emails: readonly string[],
    now: number
  ): Promise<ReadonlyMap<string, number | null>> {
    this.asked.push({ emails, now })
    return Promise.resolve(
      new Map(
        emails.map(email => [
          email,
          this.#isBroken ? null : busyUntil(this.#busy.get(email) ?? [], now)
        ])
      )
    )
  }
}
