import { type CalendarAvailability } from '@/application/ports/CalendarAvailability'
import { type BusyBlock, busyUntil } from '@/domain/busyBlock'
import { ignoreExpected } from '@/domain/expected'

// How far past now the freebusy looks: a busy time longer than that shows as
// ending there
const WINDOW_MS = 12 * 3_600_000

/**
 * The busy time of the people from the API of Twake Calendar: the Cozy id of
 * each address (`GET /api/users?email=`), then one batched
 * `POST /dav/calendars/freebusy` for all of them, with the access token of
 * the Twake SSO. A failure of any kind (no token, 401, CORS, network, an
 * answer of another shape) is no busy time.
 */
export class TwakeCalendarAvailability implements CalendarAvailability {
  readonly #apiUrl: string
  readonly #getAuthorization: () => Promise<string | null>

  constructor(apiUrl: string, getAuthorization: () => Promise<string | null>) {
    this.#apiUrl = apiUrl
    this.#getAuthorization = getAuthorization
  }

  async busyUntil(
    emails: readonly string[],
    now: number
  ): Promise<ReadonlyMap<string, number | null>> {
    const until = new Map<string, number | null>(
      emails.map(email => [email, null])
    )
    try {
      const authorization = await this.#getAuthorization()
      if (!authorization || emails.length === 0) return until
      const known = (
        await Promise.all(
          emails.map(async email => ({
            email,
            id: await this.#idOf(email, authorization)
          }))
        )
      ).filter(({ id }) => id !== null)
      if (known.length === 0) return until
      const blocks = await this.#freebusy(
        known.map(({ id }) => String(id)),
        now,
        authorization
      )
      for (const { email, id } of known) {
        until.set(email, busyUntil(blocks.get(String(id)) ?? [], now))
      }
    } catch (error) {
      ignoreExpected(error, 'calendar out of reach, nobody is shown busy')
      return new Map(emails.map(email => [email, null]))
    }
    return until
  }

  async #idOf(email: string, authorization: string): Promise<string | null> {
    const response = await fetch(
      `${this.#apiUrl}/api/users?email=${encodeURIComponent(email)}`,
      { headers: { authorization } }
    )
    if (!response.ok) throw new Error(`users ${String(response.status)}`)
    const users: unknown = await response.json()
    const id = Array.isArray(users)
      ? (users[0] as { _id?: unknown } | undefined)?._id
      : undefined
    return typeof id === 'string' ? id : null
  }

  async #freebusy(
    ids: readonly string[],
    now: number,
    authorization: string
  ): Promise<Map<string, BusyBlock[]>> {
    const response = await fetch(`${this.#apiUrl}/dav/calendars/freebusy`, {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json' },
      body: JSON.stringify({
        start: new Date(now).toISOString(),
        end: new Date(now + WINDOW_MS).toISOString(),
        users: ids
      })
    })
    if (!response.ok) throw new Error(`freebusy ${String(response.status)}`)
    const { users } = (await response.json()) as { users?: unknown }
    const blocks = new Map<string, BusyBlock[]>()
    for (const user of Array.isArray(users) ? users : []) {
      const { id, calendars } = user as { id?: unknown; calendars?: unknown }
      if (typeof id !== 'string' || !Array.isArray(calendars)) continue
      blocks.set(
        id,
        calendars.flatMap(calendar => readBlocks(calendar))
      )
    }
    return blocks
  }
}

function readBlocks(calendar: unknown): BusyBlock[] {
  const { busy } = (calendar ?? {}) as { busy?: unknown }
  if (!Array.isArray(busy)) return []
  return busy
    .map(block => {
      const { start, end } = (block ?? {}) as { start?: unknown; end?: unknown }
      return { start: readTime(start), end: readTime(end) }
    })
    .filter(block => Number.isFinite(block.start) && Number.isFinite(block.end))
}

const COMPACT_UTC = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z?$/
const HAS_ZONE = /(Z|[+-]\d\d:?\d\d)$/i

/** An ISO time or an iCalendar one (`20261210T133000Z`), epoch ms; NaN if neither. */
function readTime(value: unknown): number {
  if (typeof value !== 'string') return NaN
  const compact = COMPACT_UTC.exec(value)
  if (compact) {
    const [, year, month, day, hour, minute, second] = compact.map(Number)
    return Date.UTC(year ?? 0, (month ?? 1) - 1, day, hour, minute, second)
  }
  // ponytail: a time with no zone is taken as UTC (Date.parse would take it
  // as local); to verify against the dev calendar, which may send local time
  return Date.parse(HAS_ZONE.test(value) ? value : `${value}Z`)
}
