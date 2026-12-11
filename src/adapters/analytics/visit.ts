import { STORAGE_KEYS } from '@/domain/extensions'
import { randomId } from '@/domain/randomId'

const KEY = STORAGE_KEYS.analyticsVisit
const IDLE_MS = 30 * 60_000
const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

/** One anonymous visit: a random id and the time of its last event. */
export interface Visit {
  id: string
  lastAt: number
}

const parse = (raw: string | null): Visit | null => {
  try {
    // A missing key reads "null" and a non-object reads as an object without
    // fields: both fail the checks below
    const { id, lastAt } = Object(JSON.parse(String(raw))) as Partial<Visit>
    return typeof id === 'string' &&
      UUID_V4.test(id) &&
      typeof lastAt === 'number'
      ? { id, lastAt }
      : null
    // eslint-disable-next-line no-restricted-syntax -- expected: not JSON: no visit
  } catch {
    return null
  }
}

/**
 * The visit an event at `now` belongs to, shared by every tab through
 * localStorage; `memory` (the last one this tab used) stands in where the
 * storage refuses. The caller keeps the result as the next `memory`.
 */
export const touchVisit = (now: number, memory: Visit | null): Visit => {
  let known = memory
  try {
    known = parse(localStorage.getItem(KEY))
    // eslint-disable-next-line no-restricted-syntax -- expected: a private window: the id lives in memory
  } catch {
    // a private window: the id lives in memory
  }
  const id = known && now - known.lastAt <= IDLE_MS ? known.id : randomId()
  const visit = { id, lastAt: now }
  try {
    localStorage.setItem(KEY, JSON.stringify(visit))
    // eslint-disable-next-line no-restricted-syntax -- expected: a private window: the id lives in memory
  } catch {
    // see above
  }
  return visit
}

/** A no: the visit is forgotten. */
export const forgetVisit = (): void => {
  try {
    localStorage.removeItem(KEY)
    // eslint-disable-next-line no-restricted-syntax -- expected: a private window: nothing was kept
  } catch {
    // nothing was kept
  }
}
