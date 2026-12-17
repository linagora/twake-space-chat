export interface CalendarAvailability {
  busyUntil(
    emails: readonly string[],
    now: number
  ): Promise<ReadonlyMap<string, number | null>>
}
