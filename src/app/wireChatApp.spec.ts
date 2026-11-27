/** @jest-environment jsdom */
import { WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { sso } from '@/adapters/drive/testing'
import { TwakeTaskCreator } from '@/adapters/tasks/TwakeTaskCreator'
import { type ConsentStore } from '@/application/ports/ConsentStore'
import { type TwakeServices } from '@/domain/twakeServices'

import { type AppConfig } from './config'
import { wireChatApp } from './wireChatApp'

/*
 * Need of 2026-11-18 (Clément, option b of D40): the errors go to Sentry with
 * no consent; the consent covers the usage measurement alone. A deployment
 * with a DSN and no analytics endpoint asks nothing.
 */

const config = {
  homeserverUrl: 'https://hs.test',
  analyticsUrl: null,
  sentry: {
    dsn: 'https://key@sentry.test/7',
    environment: 'test',
    isFeedbackEnabled: false
  }
} as Partial<AppConfig>

const services = {
  tomServerUrl: null,
  sideServiceUrl: null,
  commonSettings: null,
  suggestionsUserId: null
} as Partial<TwakeServices>

const consentStore: ConsentStore = {
  read: () => Promise.resolve(null),
  write: () => Promise.resolve()
}

function wire(
  appConfig: Partial<AppConfig>,
  twakeServices: Partial<TwakeServices> = {},
  workplace: WorkplaceStack | null = null
): ReturnType<typeof wireChatApp>['app'] {
  const { app } = wireChatApp(
    { ...config, ...appConfig } as AppConfig,
    { userId: '@a:hs.test', accessToken: 't' } as never,
    {
      consentStore,
      session: { getOpenIdToken: jest.fn() }
    } as never,
    { ...services, ...twakeServices } as TwakeServices,
    {
      workplace,
      isDeployment: true,
      isLastAccount: () => Promise.resolve(true),
      leaveOtherCalls: () => Promise.resolve()
    }
  )
  return app
}

describe('the consent of a deployment', () => {
  it('asks nothing with a Sentry DSN and no analytics endpoint', () => {
    expect(wire({}).settings.analyticsConsent).toBeNull()
  })

  it('asks for the analytics when there is an endpoint, with or without Sentry', () => {
    const withSentry = wire({ analyticsUrl: 'https://analytics.test/' })
    const without = wire({
      analyticsUrl: 'https://analytics.test/',
      sentry: null
    })

    expect(withSentry.settings.analyticsConsent).not.toBeNull()
    expect(without.settings.analyticsConsent).not.toBeNull()
  })
})

// ToM-Private#13: the stack of the workplace sends « Create a task » to Tasks
describe('the form of Twake Tasks', () => {
  it('is served by the stack of the workplace', () => {
    const workplace = new WorkplaceStack(
      'https://{workplaceFqdn}',
      sso,
      'alice'
    )

    expect(wire({}, {}, workplace).taskCreator).toBeInstanceOf(TwakeTaskCreator)
  })

  it('is none without it: Tasks opens in a tab', () => {
    expect(wire({}).taskCreator).toBeNull()
  })
})
