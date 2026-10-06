import { type AnalyticsEvent } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'

/** One event on the wire (twake-react-app §12, docs/analytics.md). */
interface WireEvent {
  name: string
  properties: Record<string, unknown>
  /** The route pattern of a page view. */
  view?: string
  /** ISO 8601, when it happened. */
  at: string
}

export interface HttpAnalyticsConfig {
  /** `POST {url}/events`: ToM's `/_twake/v1/analytics`, or `ANALYTICS_URL`. */
  url: string
  app: string
  version: string
  /** The bearer of the request: the server knows the user by it. */
  getAccessToken: () => string
  /** How long events wait to be sent together. */
  flushMs?: number
}

/**
 * Sends the events to the server, which checks them against the catalogue,
 * drops those of a user who did not consent and publishes the rest
 * (twake-react-app §12). Batched: at most every few seconds, and at once with
 * `keepalive` when the page is hidden. A failure is logged and dropped: it
 * never reaches the action it reports.
 */
export class HttpAnalytics implements Analytics {
  readonly #config: HttpAnalyticsConfig
  readonly #fetch: typeof fetch
  #queue: WireEvent[] = []
  #isGranted = false
  #timer: ReturnType<typeof setTimeout> | null = null

  // Called as a function: the native fetch throws « Illegal invocation » when
  // called as a method of another object (it was, and nothing was ever sent)
  constructor(
    config: HttpAnalyticsConfig,
    fetcher: typeof fetch = (input, init) => fetch(input, init)
  ) {
    this.#config = config
    this.#fetch = fetcher
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') this.flush(true)
      })
    }
  }

  setConsent(isGranted: boolean): void {
    this.#isGranted = isGranted
    if (!isGranted) this.reset()
  }

  track(event: AnalyticsEvent): void {
    const { name, ...properties } = event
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
    const { url, app, version, getAccessToken } = this.#config
    this.#fetch(`${url}/events`, {
      method: 'POST',
      keepalive: isLeaving,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${getAccessToken()}`
      },
      body: JSON.stringify({ app, version, events })
    }).catch((error: unknown) => {
      console.warn('[analytics] the events could not be sent', error)
    })
  }

  #push(event: WireEvent): void {
    // Before a yes, nothing is kept either: a later yes sends nothing older
    if (!this.#isGranted) return
    this.#queue.push(event)
    this.#timer ??= setTimeout(() => {
      this.flush()
    }, this.#config.flushMs ?? 5000)
  }
}
