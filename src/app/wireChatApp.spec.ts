/** @jest-environment jsdom */
import { OpenIdFetch } from '@/adapters/OpenIdFetch'
import { TwakeDocs } from '@/adapters/docs/TwakeDocs'
import { WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { sso } from '@/adapters/drive/testing'
import { TwakeTaskCreator } from '@/adapters/tasks/TwakeTaskCreator'
import { type ConsentStore } from '@/application/ports/ConsentStore'
import { type TwakeServices } from '@/domain/twakeServices'
import { InMemoryCalls } from '@/test/fakes/InMemoryCalls'

import { type AppConfig } from './config'
import { wireChatApp } from './wireChatApp'

// The Twake SSO (openid-client, ESM) is not what this spec exercises
jest.mock('./twakeSso', () => ({ twakeSsoOf: () => null }))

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
  },
  // What readConfig gives without CALLS_ENABLED nor SCRIBE_ENABLED
  isCallsEnabled: true,
  isScribeEnabled: true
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
  workplace: WorkplaceStack | null = null,
  isScribeOffered = true
): ReturnType<typeof wireChatApp>['app'] {
  const { app } = wireChatApp(
    { ...config, ...appConfig } as AppConfig,
    { userId: '@a:hs.test', accessToken: 't' } as never,
    {
      consentStore,
      session: { getOpenIdToken: jest.fn() },
      calls: new InMemoryCalls()
    } as never,
    { ...services, ...twakeServices } as TwakeServices,
    {
      workplace,
      sideServiceOpenId: new OpenIdFetch(() =>
        Promise.resolve({
          access_token: 'o',
          expires_in: 3600,
          matrix_server_name: 'hs.test'
        })
      ),
      isScribeOffered,
      isDeployment: true,
      isLastAccount: () => Promise.resolve(true),
      leaveOtherCalls: () => Promise.resolve()
    }
  )
  return app
}

// Ad blockers (EasyList) refuse any `/analytics/event…` request: the side
// service takes the events at `/activity/events`
describe('where the usage events are sent', () => {
  const fetchMock = jest.fn<
    ReturnType<typeof fetch>,
    Parameters<typeof fetch>
  >()

  beforeEach(() => {
    jest.useFakeTimers()
    fetchMock
      .mockReset()
      .mockImplementation(() => Promise.resolve({ status: 200 } as Response))
    global.fetch = fetchMock
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  async function sentUrls(
    appConfig: Partial<AppConfig>,
    twakeServices: Partial<TwakeServices>
  ): Promise<string[]> {
    const app = wire(appConfig, twakeServices)
    await app.settings.analyticsConsent?.choose(true, 'pointer')
    await jest.advanceTimersByTimeAsync(10_000)
    return fetchMock.mock.calls.map(([input]) =>
      typeof input === 'string'
        ? input
        : 'url' in input
          ? input.url
          : input.href
    )
  }

  it('is the activity path of the side service of the well-known', async () => {
    const urls = await sentUrls({}, { sideServiceUrl: 'https://side.test' })

    expect(urls).toEqual(['https://side.test/activity/events'])
  })

  it('is ANALYTICS_URL when the deployment sets one', async () => {
    const urls = await sentUrls(
      { analyticsUrl: 'https://analytics.test' },
      { sideServiceUrl: 'https://side.test' }
    )

    expect(urls).toEqual(['https://analytics.test/events'])
  })
})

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

// Twake Docs: CREATE and OPEN, with the stack of the workplace and its address
describe('Twake Docs', () => {
  const workplace = new WorkplaceStack('https://{workplaceFqdn}', sso, 'alice')

  it('is served by the stack of the workplace once its address is known', () => {
    expect(
      wire({ twakeDocsUrl: 'https://docs.twake.test' }, {}, workplace).docs
    ).toBeInstanceOf(TwakeDocs)
  })

  it('is none without its address', () => {
    expect(wire({}, {}, workplace).docs).toBeNull()
  })

  it('is none without the stack of the workplace', () => {
    expect(wire({ twakeDocsUrl: 'https://docs.twake.test' }).docs).toBeNull()
  })
})

// On unless the deployment turns them off, whatever the well-known names
describe('the calls', () => {
  it('are on by default', () => {
    expect(wire({}).calls.callControls).not.toBeNull()
  })

  it('are off with CALLS_ENABLED false: no call controls', () => {
    expect(wire({ isCallsEnabled: false }).calls.callControls).toBeNull()
  })
})

describe('the Scribe', () => {
  const workplace = new WorkplaceStack('https://{workplaceFqdn}', sso, 'alice')

  it('is on by default with the stack of the workplace', () => {
    expect(wire({}, {}, workplace).scribe).not.toBeNull()
  })

  it('is off with SCRIBE_ENABLED false, the Drive picker and the Mail composer kept', () => {
    const app = wire({ isScribeEnabled: false }, {}, workplace)

    expect(app.scribe).toBeNull()
    expect(app.drivePicker).not.toBeNull()
    expect(app.mailComposer).not.toBeNull()
  })

  it('stays off without the stack of the workplace', () => {
    expect(wire({}).scribe).toBeNull()
  })

  it('is off when the plan of the user does not offer it', () => {
    const app = wire({}, {}, workplace, false)

    expect(app.scribe).toBeNull()
    expect(app.drivePicker).not.toBeNull()
  })
})
