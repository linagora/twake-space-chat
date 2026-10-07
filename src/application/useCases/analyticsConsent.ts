import {
  type InputMethod,
  type UiActionEvent
} from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type ConsentStore } from '@/application/ports/ConsentStore'

/**
 * What the choice covers, as configured: the usage measurement, the error
 * reports, or both (D40).
 */
export type ConsentScope = 'analytics' | 'errors' | 'both'

/**
 * The analytics choice of the user (twake-react-app §12, D26): nothing leaves
 * the browser before a yes, the choice can change at any time, and it lives
 * in the account settings, where the server reads it before publishing.
 */
export interface AnalyticsConsent {
  scope: ConsentScope
  /**
   * The stored choice, applied to the analytics as it is read (the settings
   * arrive with the sync). Null when the user was never asked.
   */
  read: () => Promise<boolean | null>
  choose: (isGranted: boolean, input: InputMethod) => Promise<void>
  /** At sign-out: drops what waits to be sent. */
  end: () => void
}

export function makeAnalyticsConsent(deps: {
  analytics: Analytics
  consentStore: ConsentStore
  /** Default: the analytics alone, as before the error reports. */
  scope?: ConsentScope
}): AnalyticsConsent {
  const { analytics, consentStore, scope = 'analytics' } = deps

  return {
    scope,
    read: async () => {
      const choice = await consentStore.read()
      if (choice !== null) analytics.setConsent(choice)
      return choice
    },
    choose: async (isGranted, input) => {
      analytics.setConsent(isGranted)
      // Only a yes can be told: after a no, nothing leaves the browser
      if (isGranted && scope !== 'errors') {
        analytics.track({ name: 'analytics_consent_given', input })
      }
      await consentStore.write(isGranted)
    },
    end: () => {
      analytics.reset()
    }
  }
}

export type TrackPage = (view: string) => void

/** A screen shown: `view` is a route pattern, never a URL with ids. */
export function makeTrackPage(deps: { analytics: Analytics }): TrackPage {
  return view => {
    deps.analytics.page(view)
  }
}

export type TrackUiAction = (event: UiActionEvent) => void

/** An action of a screen alone: the catalogue lists which ones. */
export function makeTrackUiAction(deps: {
  analytics: Analytics
}): TrackUiAction {
  return event => {
    deps.analytics.track(event)
  }
}
