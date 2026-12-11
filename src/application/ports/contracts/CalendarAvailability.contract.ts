// One suite of behaviours for `CalendarAvailability`, run against the
// in-memory fake (`npm test`) and, for the parts a calendar server can show,
// against the adapter. A bug from a gap between the two adds a case here.
import { type CalendarAvailability } from '@/application/ports/CalendarAvailability'

const H = 3_600_000
const NOW = Date.UTC(2026, 11, 10, 14, 0)
const at = (hours: number): number => NOW + hours * H
const busy = (from: number, to: number): { start: number; end: number } => ({
  start: at(from),
  end: at(to)
})

export interface CalendarAvailabilitySubject {
  /** The port under test. */
  port: CalendarAvailability
  /** The calendar of this address holds these busy blocks (epoch ms). */
  setBusy(
    email: string,
    blocks: readonly { start: number; end: number }[]
  ): void
  /** The calendar service cannot be reached from now on. */
  breakService(): void
}

export function describeCalendarAvailabilityContract(
  make: () => Promise<CalendarAvailabilitySubject>
): void {
  let subject: CalendarAvailabilitySubject
  let port: CalendarAvailability

  beforeEach(async () => {
    subject = await make()
    port = subject.port
  })

  it('gives the end of the busy block that holds now', async () => {
    subject.setBusy('bob@twake.test', [busy(-1, 1)])

    const until = await port.busyUntil(['bob@twake.test'], NOW)

    expect(until.get('bob@twake.test')).toBe(at(1))
  })

  it('merges the blocks that touch or overlap into one busy time', async () => {
    subject.setBusy('bob@twake.test', [busy(1, 2), busy(-1, 1), busy(1.5, 3)])

    const until = await port.busyUntil(['bob@twake.test'], NOW)

    expect(until.get('bob@twake.test')).toBe(at(3))
  })

  it('says null for someone free now, past and future blocks aside', async () => {
    subject.setBusy('bob@twake.test', [busy(-3, -1), busy(1, 2)])

    const until = await port.busyUntil(['bob@twake.test'], NOW)

    expect(until.has('bob@twake.test')).toBe(true)
    expect(until.get('bob@twake.test')).toBeNull()
  })

  it('says null for an address the calendar does not know', async () => {
    const until = await port.busyUntil(['nobody@twake.test'], NOW)

    expect(until.get('nobody@twake.test')).toBeNull()
  })

  it('answers each address of one call on its own', async () => {
    subject.setBusy('bob@twake.test', [busy(-1, 1)])
    subject.setBusy('carol@twake.test', [busy(-1, 2)])

    const until = await port.busyUntil(
      ['bob@twake.test', 'dana@twake.test', 'carol@twake.test'],
      NOW
    )

    expect(Object.fromEntries(until)).toEqual({
      'bob@twake.test': at(1),
      'dana@twake.test': null,
      'carol@twake.test': at(2)
    })
  })

  it('answers an empty map to no address', async () => {
    expect((await port.busyUntil([], NOW)).size).toBe(0)
  })

  // A failure (401, CORS, network) is no busy line, never an error shown
  it('never rejects when the service cannot be reached: nobody is busy', async () => {
    subject.setBusy('bob@twake.test', [busy(-1, 1)])
    subject.breakService()

    const until = await port.busyUntil(['bob@twake.test'], NOW)

    expect(until.get('bob@twake.test') ?? null).toBeNull()
  })
}
