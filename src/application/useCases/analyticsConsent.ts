import {
  type InputMethod,
  type UiActionEvent
} from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type ConsentStore } from '@/application/ports/ConsentStore'

export interface AnalyticsConsent {
  read: () => Promise<boolean | null>
  choose: (isGranted: boolean, input: InputMethod) => Promise<void>
  end: () => void
}

export function makeAnalyticsConsent(deps: {
  analytics: Analytics
  consentStore: ConsentStore
}): AnalyticsConsent {
  const { analytics, consentStore } = deps

  return {
    read: async () => {
      const choice = await consentStore.read()
      if (choice !== null) analytics.setConsent(choice)
      return choice
    },
    choose: async (isGranted, input) => {
      analytics.setConsent(isGranted)
      if (isGranted) {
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

export function makeTrackPage(deps: { analytics: Analytics }): TrackPage {
  return view => {
    deps.analytics.page(view)
  }
}

export type TrackUiAction = (event: UiActionEvent) => void

export function makeTrackUiAction(deps: {
  analytics: Analytics
}): TrackUiAction {
  return event => {
    deps.analytics.track(event)
  }
}
