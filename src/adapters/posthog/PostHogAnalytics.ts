import posthog, { type PostHog } from 'posthog-js'

import { type AnalyticsEvent } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'

export interface PostHogConfig {
  /** Project key, from the runtime configuration (`window.POSTHOG_KEY`). */
  key: string
  /** The self-hosted EU instance (`window.POSTHOG_HOST`). */
  host: string
  appName: string
  appVersion: string
}

/** What the adapter uses of posthog-js: lets a test wire a recording client. */
export type PostHogClient = Pick<
  PostHog,
  'capture' | 'identify' | 'reset' | 'opt_in_capturing' | 'opt_out_capturing'
>

/**
 * Reports to the self-hosted PostHog (twake-react-app §12). Nothing is sent
 * until `setConsent(true)`. Tracking never throws: a failure is logged and
 * swallowed, so it cannot break the action it reports.
 */
export class PostHogAnalytics implements Analytics {
  readonly #client: PostHogClient
  readonly #appName: string
  readonly #appVersion: string

  constructor(
    config: Pick<PostHogConfig, 'appName' | 'appVersion'>,
    client: PostHogClient
  ) {
    this.#client = client
    this.#appName = config.appName
    this.#appVersion = config.appVersion
  }

  /** The user accepts or refuses analytics; the choice can change any time. */
  setConsent(isGranted: boolean): void {
    this.#run(() => {
      if (isGranted) this.#client.opt_in_capturing()
      else this.#client.opt_out_capturing()
    })
  }

  track(event: AnalyticsEvent): void {
    const { name, ...properties } = event
    this.#capture(name, properties)
  }

  page(view: string): void {
    this.#capture('$pageview', { view })
  }

  identify(userId: string): void {
    this.#run(() => {
      this.#client.identify(userId)
    })
  }

  reset(): void {
    this.#run(() => {
      this.#client.reset()
    })
  }

  #capture(name: string, properties: Record<string, unknown>): void {
    this.#run(() => {
      this.#client.capture(name, {
        ...properties,
        app: this.#appName,
        app_version: this.#appVersion
      })
    })
  }

  #run(action: () => void): void {
    try {
      action()
    } catch (error) {
      console.warn('[analytics] PostHog call failed', error)
    }
  }
}

/**
 * Starts posthog-js opted out, with everything that could send content off:
 * no autocapture (it sends the text of the clicked element), no automatic
 * page view (the router reports views), no session recording.
 */
export function makePostHogAnalytics(config: PostHogConfig): PostHogAnalytics {
  posthog.init(config.key, {
    api_host: config.host,
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: false,
    disable_session_recording: true,
    opt_out_capturing_by_default: true,
    // Same rule as the OIDC tokens: nothing in web storage
    persistence: 'memory'
  })
  return new PostHogAnalytics(config, posthog)
}
