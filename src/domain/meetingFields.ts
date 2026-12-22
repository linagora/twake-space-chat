import { type RoomMeeting } from './roomMeetings'

const ADDRESS = /[^\s@]+@[^\s@]+/

export function nameOf(name: string | null): string | null {
  return name !== null && !ADDRESS.test(name) ? name : null
}

export function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function isDate(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value))
}

export function textOf(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export function linkOf(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
      ? url.href
      : null
  } catch {
    return null
  }
}

export function hasMeetingUid(
  meetings: readonly RoomMeeting[],
  uid: string | undefined
): boolean {
  return !!uid && meetings.some(entry => entry.meeting?.uid === uid)
}
