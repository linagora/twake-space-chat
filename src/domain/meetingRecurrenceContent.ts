import { type MeetingContent } from './extensions'
import { isRecord } from './meetingFields'

/**
 * A series of Twake Calendar: the rule (RFC 5545 text), the occurrences left
 * out and those changed. The hours of an exception are local times
 * `YYYY-MM-DDTHH:mm:ss` of the zone of the event, `YYYY-MM-DD` when all-day.
 */
export interface MeetingRecurrence {
  rrule: string
  exdates: readonly string[]
  overrides: readonly MeetingOverride[]
}

export interface MeetingOverride {
  recurrenceId: string
  start: string
  end: string
  cancelled: boolean
}

// Any member can send a key; an event holds 65 536 bytes in all. At these
// caps the recurrence is about 30 kB at most, the rest of a card 10 kB.
/** Past this, the rule is dropped: a cut rule would be another rule. */
export const MAX_RULE_LENGTH = 1000
/** A year of exceptions; past it the latest are kept. */
export const MAX_EXDATES = 365
/** Past it the latest are kept. */
export const MAX_OVERRIDES = 100
/** A local time is 19 characters; longer is no date. */
const MAX_DATE_LENGTH = 32

/**
 * The recurrence of an event of Calendar (`recurrenceId`) or of the key of a
 * message (`recurrence_id`), read as untrusted; undefined for a one-off or
 * anything malformed: the event is kept, as a one-off.
 */
export function readRecurrence(value: unknown): MeetingRecurrence | undefined {
  if (!isRecord(value) || Array.isArray(value)) return undefined
  const { rrule, exdates, overrides } = value
  if (!isRule(rrule) || !Array.isArray(exdates) || !Array.isArray(overrides)) {
    return undefined
  }
  const dates = exdates as unknown[]
  const changes = (overrides as unknown[]).map(readOverride)
  return dates.every(isDateText) && changes.every(change => change !== null)
    ? {
        rrule,
        exdates: latest(dates, text => text, MAX_EXDATES),
        overrides: latest(changes, change => change.recurrenceId, MAX_OVERRIDES)
      }
    : undefined
}

/** The last `max` by date: the past ones no longer matter (local times sort as text). */
function latest<T>(list: T[], dateOf: (item: T) => string, max: number): T[] {
  return list.length <= max
    ? list
    : list.toSorted((a, b) => dateOf(a).localeCompare(dateOf(b))).slice(-max)
}

function isRule(value: unknown): value is string {
  return (
    typeof value === 'string' && value !== '' && value.length <= MAX_RULE_LENGTH
  )
}

function readOverride(value: unknown): MeetingOverride | null {
  if (!isRecord(value)) return null
  const { start, end, cancelled } = value
  const recurrenceId = value.recurrence_id ?? value.recurrenceId
  return isDateText(recurrenceId) &&
    isDateText(start) &&
    isDateText(end) &&
    typeof cancelled === 'boolean'
    ? { recurrenceId, start, end, cancelled }
    : null
}

function isDateText(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_DATE_LENGTH
}

/** The recurrence as the key of a message writes it. */
export function toRecurrenceContent(
  recurrence: MeetingRecurrence | null | undefined
): Pick<MeetingContent, 'recurrence'> {
  return recurrence
    ? {
        recurrence: {
          rrule: recurrence.rrule,
          exdates: [...recurrence.exdates],
          overrides: recurrence.overrides.map(
            ({ recurrenceId, start, end, cancelled }) => ({
              recurrence_id: recurrenceId,
              start,
              end,
              cancelled
            })
          )
        }
      }
    : {}
}
