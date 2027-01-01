/** @jest-environment jsdom */
import { OpenIdFetch } from '@/adapters/OpenIdFetch'
import { WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { sso } from '@/adapters/drive/testing'
import { TwakeTaskCreator } from '@/adapters/tasks/TwakeTaskCreator'
import { type ConsentStore } from '@/application/ports/ConsentStore'
import { type TwakeServices } from '@/domain/twakeServices'
import { InMemoryCalls } from '@/test/fakes/InMemoryCalls'

import { type AppConfig } from './config'
import { isTeamsTab } from './teamsTab'
import { wireChatApp, type WireOptions } from './wireChatApp'

jest.mock('./twakeSso', () => ({ twakeSsoOf: () => null }))
jest.mock('./teamsTab', () => ({ isTeamsTab: jest.fn() }))

const config = {
  homeserverUrl: 'https://hs.test',
  analyticsUrl: null,
  sentry: {
    dsn: 'https://key@sentry.test/7',
    environment: 'test',
    isFeedbackEnabled: false
  },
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
  isScribeOffered = true,
  sso: WireOptions['sso'] = null
): ReturnType<typeof wireChatApp>['app'] {
  const { app } = wireChatApp(
    { ...config, ...appConfig } as AppConfig,
    {
      homeserverUrl: 'https://hs.test',
      userId: '@a:hs.test',
      accessToken: 't'
    } as never,
    {
      consentStore,
      roomList: {},
      session: { getOpenIdToken: jest.fn() },
      calls: new InMemoryCalls()
    } as never,
    { ...services, ...twakeServices } as TwakeServices,
    {
      workplace,
      sso,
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

describe('the notifications of the browser', () => {
  const webPush = {
    vapidPublicKey: 'key',
    gatewayUrl: 'https://push.test/notify',
    appId: 'app.test'
  }

  beforeEach(() => {
    Object.assign(window, { Notification: { permission: 'default' } })
  })

  it('are asked for in a browser, with the push of the deployment', () => {
    const { notifications } = wire({ webPush })

    expect(notifications.fetchNotificationDevice().permission).toBe('default')
    expect(notifications.syncWebPush).not.toBeNull()
  })

  it('are left alone in the tab of Teams, which notifies by itself', () => {
    jest.mocked(isTeamsTab).mockReturnValue(true)
    const { notifications } = wire({ webPush })

    expect(notifications.fetchNotificationDevice().permission).toBe(
      'unsupported'
    )
    expect(notifications.syncWebPush).toBeNull()
  })
})

describe('the bots without a session of the Twake SSO', () => {
  const fetchMock = jest.fn<
    ReturnType<typeof fetch>,
    Parameters<typeof fetch>
  >()
  beforeEach(() => {
    fetchMock.mockReset()
    global.fetch = fetchMock
  })

  const signedOut = (): NonNullable<WireOptions['sso']> & {
    startLoginSilently: jest.Mock
  } => ({
    getAuthorizationHeader: () => Promise.resolve(null),
    startLoginSilently: jest.fn(() =>
      Promise.reject(new Error('login_required'))
    )
  })

  it('asks the hidden frame once, then answers signin_required without a request', async () => {
    const sso = signedOut()
    const app = wire(
      {},
      { sideServiceUrl: 'https://side.test' },
      null,
      true,
      sso
    )

    expect(await app.bots?.list()).toEqual({
      ok: false,
      error: 'signin_required'
    })
    expect(await app.bots?.list()).toEqual({
      ok: false,
      error: 'signin_required'
    })

    expect(sso.startLoginSilently).toHaveBeenCalledTimes(1)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('calls the side service with the token the hidden frame gave', async () => {
    let token: string | null = null
    const sso = {
      getAuthorizationHeader: () => Promise.resolve(token),
      startLoginSilently: () => {
        token = 'Bearer from-frame'
        return Promise.resolve()
      }
    }
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve([])
    } as Response)
    const app = wire(
      {},
      { sideServiceUrl: 'https://side.test' },
      null,
      true,
      sso
    )

    expect(await app.bots?.list()).toEqual({ ok: true, bots: [] })

    const [url, init] = fetchMock.mock.calls[0] ?? []
    expect(url).toBe('https://side.test/bots')
    expect(init?.headers).toMatchObject({ authorization: 'Bearer from-frame' })
  })
})
