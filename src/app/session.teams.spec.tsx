/** @jest-environment jsdom */
import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'
import { STORAGE_KEYS } from '@/domain/extensions'

import { type AppConfig } from './config'
import { type SharedSessionEvent } from './matrixWorker'
import type { useSession } from './session'

const HS = 'https://hs.test'
const ALICE: MatrixCredentials = {
  homeserverUrl: HS,
  userId: '@alice:hs.test',
  deviceId: 'D',
  accessToken: 't'
}
const BOB = { ...ALICE, userId: '@bob:hs.test' }
const CONFIG = { homeserverUrl: HS } as AppConfig
const tabOf = (account: string): AppConfig => ({
  ...CONFIG,
  teamsTenant: { account, isServed: true, signInCode: null }
})

const stored = new Map<string, MatrixCredentials[]>()
let running: MatrixCredentials[] = []
let tellPage: (userId: string, event: SharedSessionEvent) => void = jest.fn()
const reloads = jest.fn()
const navigations = jest.fn()
const windows = jest.fn<Promise<URL>, [(redirectUrl: string) => string]>()
const pairings = jest.fn()
const unpairings = jest.fn()
const stops = jest.fn()

jest.mock('./teamsTab', () => ({
  ...jest.requireActual<object>('./teamsTab'),
  isTeamsTab: () => true,
  isHosted: () => true,
  signInWithTeams: (
    _config: unknown,
    ssoLoginUrl: (redirectUrl: string) => string
  ) => windows(ssoLoginUrl),
  pairWithTeams: (_config: unknown, { userId }: MatrixCredentials) => {
    pairings(userId)
    return Promise.resolve()
  },
  unpairFromTeams: (_config: unknown, userId: string) => {
    unpairings(userId)
    return new Promise(() => undefined)
  }
}))
jest.mock('./sharedSession', () => ({
  connectSharedSession: () => ({
    control: {
      prepare: () => Promise.resolve(),
      running: () => Promise.resolve(running),
      probe: () => Promise.resolve(true),
      start: (each: MatrixCredentials) => Promise.resolve(each),
      subscribeEvents: (listener: typeof tellPage) => {
        tellPage = listener
        return () => undefined
      }
    },
    servicesOf: () => ({})
  })
}))
jest.mock('./reloadPage', () => ({
  reloadPage: () => {
    reloads()
  }
}))
jest.mock('./navigatePage', () => ({
  assignPage: (url: string) => {
    navigations(url)
  },
  replacePage: (url: string) => {
    navigations(url)
  }
}))
jest.mock('./wireChatApp', () => ({
  wireChatApp: () => ({
    app: { calls: {} },
    stop: () => {
      stops()
      return Promise.resolve()
    }
  })
}))
jest.mock('./twakeSso', () => ({
  completeTwakeSso: () => Promise.resolve(),
  signInTwakeSso: () => () => Promise.resolve(false),
  twakeSsoOf: () => null,
  platformOf: () => null,
  twakeSsoAsked: () => Promise.resolve()
}))
jest.mock('@/adapters/tom/discoverTwakeServices', () => ({
  discoverTwakeServices: () => Promise.resolve({ liveKitUrl: null })
}))
jest.mock('@/adapters/matrix/startMatrixChat', () => ({
  DEVICE_KEYS_DIVERGED: 'diverged'
}))
jest.mock('@/adapters/matrix/persistentSession', () => ({
  STORE_KEY_UNREADABLE: 'unreadable',
  indexedDbSessionVault: () => ({ scope: '' }),
  scopedSessionVault: (_vault: unknown, scope: string) => ({ scope }),
  readPersistentSessions: ({ scope }: { scope: string }) => {
    const accounts = stored.get(scope) ?? []
    return Promise.resolve({ accounts, active: accounts[0]?.userId ?? null })
  },
  forgetPersistentSession: () => Promise.resolve(),
  storePersistentSession: () => Promise.resolve(),
  saveActiveSession: () => Promise.resolve()
}))
jest.mock('@/adapters/matrix/sessionStore', () => ({
  isSessionValid: () => Promise.resolve(true),
  readRetryAfterSeconds: () => null
}))
jest.mock('@/adapters/matrix/matrixLogin', () => ({
  ...jest.requireActual<object>('@/adapters/matrix/matrixLogin'),
  loginWithToken: (homeserverUrl: string, loginToken: string) =>
    homeserverUrl === HS && loginToken === 'login-token'
      ? Promise.resolve(ALICE)
      : Promise.reject(new Error('login_failed'))
}))

let api: ReturnType<typeof useSession> | null = null
const session = (): ReturnType<typeof useSession> => {
  if (!api) throw new Error('not rendered')
  return api
}

const inAct = async (work: () => unknown): Promise<void> => {
  const { act } = await import('@testing-library/react')
  await act(async () => {
    work()
    await new Promise(resolve => setTimeout(resolve, 50))
  })
}

async function openTab(
  accounts: MatrixCredentials[],
  config = CONFIG
): Promise<void> {
  stored.set(config.teamsTenant?.account ?? '', accounts)
  jest.resetModules()
  process.env.RTL_SKIP_AUTO_CLEANUP = 'true'
  const { render } = await import('@testing-library/react')
  const { SessionProvider, useSession: useFreshSession } =
    await import('./session')
  function Watch(): null {
    api = useFreshSession()
    return null
  }
  await inAct(() =>
    render(
      <SessionProvider config={config}>
        <Watch />
      </SessionProvider>
    )
  )
}

beforeEach(() => {
  Object.assign(Object.getPrototypeOf(performance) as object, {
    mark: () => ({}),
    getEntriesByName: () => []
  })
  localStorage.clear()
  sessionStorage.clear()
  stored.clear()
  running = []
})

describe('the session of the tab of Teams', () => {
  it('waits for a click: the page neither leaves for the SSO nor signs in by itself', async () => {
    await openTab([])

    expect(session().state).toEqual({ status: 'signed-out', error: null })
    expect(navigations).not.toHaveBeenCalled()
    expect(windows).not.toHaveBeenCalled()
  })

  it('signs in through the window of Teams, then pairs the account', async () => {
    windows.mockImplementation(ssoLoginUrl => {
      const callback = `${HS}/embed/teams-callback?state=teams-1`
      expect(ssoLoginUrl(callback)).toContain(encodeURIComponent(callback))
      return Promise.resolve(new URL(`${callback}&loginToken=login-token`))
    })
    await openTab([])
    await inAct(() => {
      session().signIn()
    })

    expect(session().state).toMatchObject({
      status: 'ready',
      activeUserId: ALICE.userId
    })
    expect(pairings).toHaveBeenCalledWith(ALICE.userId)
    expect(navigations).not.toHaveBeenCalled()
  })

  it.each([
    ['says nothing when the user closes the window', 'CancelledByUser', null],
    ['tells a window that failed', 'FailedToOpenWindow', 'FailedToOpenWindow']
  ])('%s', async (_what, reason, error) => {
    windows.mockRejectedValue(new Error(reason))
    await openTab([])
    await inAct(() => {
      session().signIn()
    })

    expect(session().state).toEqual({ status: 'signed-out', error })
  })

  it('opens the account it kept', async () => {
    await openTab([ALICE])

    expect(session().state).toMatchObject({ status: 'ready' })
    expect(pairings).toHaveBeenCalledTimes(1)
  })

  it('keeps the accounts of each account of Teams apart in one browser', async () => {
    await openTab([ALICE], tabOf('tenant/alice'))
    expect(session().state).toMatchObject({ status: 'ready' })

    await openTab([], tabOf('other-tenant/bob'))
    expect(session().state).toEqual({ status: 'signed-out', error: null })
  })

  it.each([
    ['joins the account another tab adds', CONFIG, [ALICE, BOB]],
    [
      'never joins the one of another account of Teams',
      tabOf('tenant/alice'),
      [ALICE]
    ]
  ])('%s', async (_what, config, accounts) => {
    await openTab([ALICE], config)
    running = [ALICE, BOB]
    await inAct(() => {
      tellPage(BOB.userId, 'started')
    })

    const { state } = session()
    expect(
      state.status === 'ready' && state.accounts.map(({ userId }) => userId)
    ).toEqual(accounts.map(({ userId }) => userId))
  })

  it('reloads when the homeserver ends the session, never the SSO on the page', async () => {
    await openTab([ALICE])
    await inAct(() => {
      tellPage(ALICE.userId, 'soft')
    })

    expect(reloads).toHaveBeenCalledTimes(1)
    expect(navigations).not.toHaveBeenCalled()
  })

  it('ends the pairing at sign-out, and never waits for the service', async () => {
    await openTab([ALICE])
    await inAct(() => session().signOut())

    expect(unpairings).toHaveBeenCalledWith(ALICE.userId)
    expect(sessionStorage.getItem(STORAGE_KEYS.noAutoSignIn)).toBe('1')
  })

  it.each([
    ['this account', () => session().signOut()],
    ['every account', () => session().signOutAll()]
  ])(
    'sends what waits for an undo before it ends the session of %s, even when one of them fails',
    async (_which, signOut) => {
      await openTab([ALICE])
      const { held } = await import('./heldActions')
      const order: string[] = []
      stops.mockImplementation(() => order.push('session ended'))
      held.add(() => Promise.reject(new Error('down')))
      held.add(async () => {
        await Promise.resolve()
        order.push('message deleted')
      })
      await inAct(signOut)

      expect(order).toEqual(['message deleted', 'session ended'])
    }
  )
})
