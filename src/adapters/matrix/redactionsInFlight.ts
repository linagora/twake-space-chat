import { EventStatus, type MatrixEvent } from 'matrix-js-sdk'

/**
 * Ids of the events a local redaction is taking back. In « chronological »
 * pending order the SDK puts the echo of a redaction in the live timeline and
 * never marks its target redacted: a read must skip it itself. A redaction
 * that failed (NOT_SENT) or was cancelled takes nothing back.
 */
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
