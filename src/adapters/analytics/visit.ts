import { ignoreExpected } from '@/domain/expected'
import { STORAGE_KEYS } from '@/domain/extensions'
import { randomId } from '@/domain/randomId'

const KEY = STORAGE_KEYS.analyticsVisit
const IDLE_MS = 30 * 60_000
const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

export interface Visit {
  id: string
  lastAt: number
}

const parse = (raw: string | null): Visit | null => {
  try {
    const { id, lastAt } = Object(JSON.parse(String(raw))) as Partial<Visit>
    return typeof id === 'string' &&
      UUID_V4.test(id) &&
      typeof lastAt === 'number'
      ? { id, lastAt }
      : null
  } catch (error) {
    ignoreExpected(error, 'not JSON: no visit')
    return null
  }
}

export const touchVisit = (now: number, memory: Visit | null): Visit => {
  let known = memory
  try {
    known = parse(localStorage.getItem(KEY))
  } catch (error) {
    ignoreExpected(error, 'a private window: the id lives in memory')
    // a private window: the id lives in memory
  }
  const id = known && now - known.lastAt <= IDLE_MS ? known.id : randomId()
  const visit = { id, lastAt: now }
  try {
    localStorage.setItem(KEY, JSON.stringify(visit))
  } catch (error) {
    ignoreExpected(error, 'a private window: the id lives in memory')
    // see above
  }
  return visit
}

export const forgetVisit = (): void => {
  try {
    localStorage.removeItem(KEY)
  } catch (error) {
    ignoreExpected(error, 'a private window: nothing was kept')
    // nothing was kept
  }
}
