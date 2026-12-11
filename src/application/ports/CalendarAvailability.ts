/**
 * The calendar of the people, for what they are busy with right now (Twake
 * Calendar). Absent without the API of the calendar: no busy line.
 */
export interface CalendarAvailability {
  /**
   * For each address, the end of the busy time that holds `now` (epoch ms),
   * null when free, unknown or when the calendar cannot be read. Never
   * rejects: an outage is no busy line.
   */
  busyUntil(
    emails: readonly string[],
    now: number
  ): Promise<ReadonlyMap<string, number | null>>
}
