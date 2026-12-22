import { type OpenIdFetch } from '@/adapters/OpenIdFetch'
import { type AnalyticsEvent } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'

import { forgetVisit, touchVisit, type Visit } from './visit'

interface WireEvent {
  name: string
  properties: Record<string, unknown>
  view?: string
  at: string
}

interface HttpAnalyticsConfig {
  url: string
  app: string
  version: string
  openId: Pick<OpenIdFetch, 'fetch'>
  flushMs?: number
}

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
