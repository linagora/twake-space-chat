import { type VisitorReactions } from '@/application/ports/VisitorReactions'
import { isRecord } from '@/domain/json'

/** At most that many messages a request, as ToM takes them. */
const MAX_EVENTS = 100

/**
 * `GET /_twake/v1/public-pages/reactions` of ToM (D122): public data, no
 * token. `baseUrl` is the one of the public pages (`PUBLIC_PAGES_URL`).
 */
export class TomVisitorReactions implements VisitorReactions {
  readonly #baseUrl: string

  constructor(baseUrl: string) {
    this.#baseUrl = baseUrl
  }

  async fetch(
    roomId: string,
    eventIds: readonly string[]
  ): Promise<Record<string, Record<string, number>>> {
    if (eventIds.length === 0) return {}
    const query = new URLSearchParams({ room_id: roomId })
    for (const id of eventIds.slice(-MAX_EVENTS)) query.append('event_id', id)
    try {
      const response = await fetch(
        `${this.#baseUrl}/_twake/v1/public-pages/reactions?${query.toString()}`
      )
      if (!response.ok) return {}
      const body: unknown = await response.json()
      return isRecord(body) ? readCounts(body.reactions) : {}
    } catch {
      return {}
    }
  }
}

/** Only positive whole counts, by event and emoji. */
export function readCounts(
  value: unknown
): Record<string, Record<string, number>> {
  if (!isRecord(value)) return {}
  return Object.fromEntries(
    Object.entries(value).map(([eventId, counts]) => [
      eventId,
      isRecord(counts)
        ? Object.fromEntries(
            Object.entries(counts).filter(
              (entry): entry is [string, number] =>
                Number.isInteger(entry[1]) && (entry[1] as number) > 0
            )
          )
        : {}
    ])
  )
}
