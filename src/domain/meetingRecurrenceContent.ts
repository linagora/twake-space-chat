import { type MeetingContent } from './extensions'
import { isRecord } from './meetingFields'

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

export const MAX_RULE_LENGTH = 1000
export const MAX_EXDATES = 365
export const MAX_OVERRIDES = 100
const MAX_DATE_LENGTH = 32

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
