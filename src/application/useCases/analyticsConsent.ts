import {
  type InputMethod,
  type UiActionEvent
} from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type ConsentStore } from '@/application/ports/ConsentStore'

/**
 * The analytics choice of the user (twake-react-app §12, D5): nothing leaves
 * the browser before a yes, the choice can change at any time, and the user
 * is known only by a pseudonymous id (D24).
 */
export interface AnalyticsConsent {
  /** Null when the user was never asked: the screens ask. */
  read: () => boolean | null
  choose: (isGranted: boolean, input: InputMethod) => void
  /** At sign-in: applies the stored choice for this user. */
  start: (pseudonymousId: string) => void
  /** At sign-out: forgets who the user was. */
  end: () => void
}

export function makeAnalyticsConsent(deps: {
  analytics: Analytics
  consentStore: ConsentStore
}): AnalyticsConsent {
  const { analytics, consentStore } = deps
  let userId: string | null = null

  const apply = (isGranted: boolean): void => {
    analytics.setConsent(isGranted)
    if (isGranted && userId) analytics.identify(userId)
    if (!isGranted) analytics.reset()
  }

  return {
    read: () => consentStore.read(),
    choose: (isGranted, input) => {
      consentStore.write(isGranted)
      apply(isGranted)
      // Only a yes can be told: after a no, nothing leaves the browser
      if (isGranted) analytics.track({ name: 'analytics_consent_given', input })
    },
    start: pseudonymousId => {
      userId = pseudonymousId
      if (consentStore.read() === true) apply(true)
    },
    end: () => {
      userId = null
      analytics.reset()
    }
  }
}

/**
 * A stable id that tells the same user apart without naming them: the
 * SHA-256 of the Matrix id, which carries the login (D24).
 */
export async function makePseudonymousId(userId: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(userId)
  )
  return [...new Uint8Array(digest)]
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('')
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
