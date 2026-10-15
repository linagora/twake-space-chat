const DAY_MS = 24 * 60 * 60 * 1000

const startOfDay = (time: number): number => new Date(time).setHours(0, 0, 0, 0)

/**
 * When a proposed meeting is, in the language of the user: « tomorrow
 * 8:00–8:30 » (the day by name for yesterday, today and tomorrow, by its
 * date otherwise).
 */
export function describeMeetingTime(
  startTs: number,
  endTs: number,
  now: number,
  language: string
): string {
  const days = Math.round((startOfDay(startTs) - startOfDay(now)) / DAY_MS)
  const day =
    Math.abs(days) <= 1
      ? new Intl.RelativeTimeFormat(language, { numeric: 'auto' }).format(
          days,
          'day'
        )
      : new Intl.DateTimeFormat(language, {
          weekday: 'short',
          day: 'numeric',
          month: 'short'
        }).format(startTs)
  const hour = new Intl.DateTimeFormat(language, {
    hour: 'numeric',
    minute: '2-digit'
  })
  return `${day} ${hour.format(startTs)}–${hour.format(endTs)}`
}

/**
 * « Michel », « Michel, Paul », « Michel +2 » for more than two. `total` counts
 * the people with or without a name: the ones unnamed still count in « +N ».
 */
export function describePeople(
  names: readonly string[],
  total = names.length
): string {
  const [first, second] = names
  if (first === undefined) return ''
  if (total === names.length) {
    if (second === undefined) return first
    if (names.length === 2) return `${first}, ${second}`
  }
  return `${first} +${String(total - 1)}`
}
