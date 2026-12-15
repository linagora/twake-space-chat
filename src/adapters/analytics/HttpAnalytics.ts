import { type OpenIdFetch } from '@/adapters/OpenIdFetch'
import { type AnalyticsEvent } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'

import { forgetVisit, touchVisit, type Visit } from './visit'

/** One event on the wire (twake-react-app §12, docs/analytics.md). */
interface WireEvent {
  name: string
  properties: Record<string, unknown>
  /** The route pattern of a page view. */
  view?: string
  /** ISO 8601, when it happened. */
  at: string
}

interface HttpAnalyticsConfig {
  /** `POST {url}/events`: `/analytics` of the side service, or `ANALYTICS_URL`. */
  url: string
  app: string
  version: string
  /** A Matrix OpenID token, never the access token: the server knows the user by it. */
  openId: Pick<OpenIdFetch, 'fetch'>
  /** How long events wait to be sent together. */
  flushMs?: number
}

/**
 * Sends the events to the side service, which publishes them to the user
 * activity bridge, and from there to PostHog (twake-react-app §12, D404).
 * Only a user who consented sends anything: the service cannot read the
 * account data. Batched: at most every few seconds, and at once with
 * `keepalive` when the page is hidden. A failure is logged and dropped: it
 * never reaches the action it reports.
 */
export class HttpAnalytics implements Analytics {
  readonly #config: HttpAnalyticsConfig
  #queue: WireEvent[] = []
  #isGranted = false
  #visit: Visit | null = null
  #timer: ReturnType<typeof setTimeout> | null = null

  constructor(config: HttpAnalyticsConfig) {
    this.#config = config
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') this.flush(true)
      })
    }
  }

  setConsent(isGranted: boolean): void {
    this.#isGranted = isGranted
    if (!isGranted) {
      this.reset()
      this.#visit = null
      forgetVisit()
    }
  }

  track(event: AnalyticsEvent): void {
    // No room id leaves the browser: a direct one is stable and belongs to two people
    const { name, ...properties } = { ...event } as Record<string, unknown> & {
      name: string
    }
    delete properties.roomId
    delete properties.toRoomId
    this.#push({ name, properties, at: new Date().toISOString() })
  }

  page(view: string): void {
    this.#push({
      name: 'page_viewed',
      properties: {},
      view,
      at: new Date().toISOString()
    })
  }

  reset(): void {
    this.#queue = []
    if (this.#timer) clearTimeout(this.#timer)
    this.#timer = null
  }

  /**
   * Sends what waits now. `isLeaving`: the page is hidden and may close,
   * the browser finishes the request alone (`keepalive`, bodies up to 64 kB).
   */
  flush(isLeaving = false): void {
    if (this.#timer) clearTimeout(this.#timer)
    this.#timer = null
    if (this.#queue.length === 0) return
    const events = this.#queue
    this.#queue = []
    const { url, app, version, openId } = this.#config
    openId
      .fetch(`${url}/events`, {
        method: 'POST',
        keepalive: isLeaving,
        body: { app, version, visit: this.#visit?.id, events }
      })
      .catch((error: unknown) => {
        console.warn('[analytics] the events could not be sent', error)
      })
  }

  #push(event: WireEvent): void {
    // Before a yes, nothing is kept either: a later yes sends nothing older
    if (!this.#isGranted) return
    this.#visit = touchVisit(Date.now(), this.#visit)
    this.#queue.push({
      ...event,
      properties: { ...event.properties, client: 'react' }
    })
    this.#timer ??= setTimeout(() => {
      this.flush()
    }, this.#config.flushMs ?? 5000)
  }
}
