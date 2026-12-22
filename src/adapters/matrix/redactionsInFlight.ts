import { EventStatus, type MatrixEvent } from 'matrix-js-sdk'

export function redactionsInFlight(
  events: readonly MatrixEvent[]
): ReadonlySet<string> {
  const ids = new Set<string>()
  for (const event of events) {
    const { status } = event
    const target = event.event.redacts
    if (
      target &&
      status &&
      status !== EventStatus.NOT_SENT &&
      status !== EventStatus.CANCELLED
    ) {
      ids.add(target)
    }
  }
  return ids
}
