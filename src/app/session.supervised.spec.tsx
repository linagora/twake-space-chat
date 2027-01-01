/** @jest-environment jsdom */
import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'

import { type AppConfig } from './config'
import type { useSession } from './session'

const HS = 'https://hs.test'
const credentials = (name: string): MatrixCredentials => ({
  homeserverUrl: HS,
  userId: `@${name}:hs.test`,
  deviceId: `D${name}`,
  accessToken: `t${name}`
})
const BOT = {
  userId: '@bot.a.hermes:hs.test',
  deviceId: 'SUPERVISION',
  accessToken: 'syt_supervision',
  homeserverUrl: HS
}

let stored: MatrixCredentials[] = []
const startCalls = jest.fn()
const storeCalls = jest.fn()
const signOutCalls = jest.fn()
const forgetCalls = jest.fn()
let mockSsoName: string | null = null
const silentCalls = jest.fn()
const pendingCalls = jest.fn()
let mockSilentLogin = Promise.resolve()

jest.mock('./sharedSession', () => ({
  connectSharedSession: () => ({
    control: {
      prepare: () => Promise.resolve(),
      running: () => Promise.resolve([]),
      probe: () => Promise.resolve(true),
      stopAll: () => Promise.resolve(),
      start: (each: MatrixCredentials) => {
        startCalls(each)
        return Promise.resolve(each)
      },
      subscribeEvents: () => () => undefined
    },
    servicesOf: () => ({})
  })
}))
jest.mock('./reloadPage', () => ({ reloadPage: jest.fn() }), { virtual: true })
jest.mock(
  './navigatePage',
  () => ({ assignPage: jest.fn(), replacePage: jest.fn() }),
  { virtual: true }
)
jest.mock('./wireChatApp', () => ({
  wireChatApp: () => ({ app: { calls: {} }, stop: () => Promise.resolve() })
}))
jest.mock('./twakeSso', () => ({
  completeTwakeSso: () => Promise.resolve(),
  signInTwakeSso: () => () => Promise.resolve(false),
  twakeSsoOf: () =>
    mockSsoName === null
      ? null
      : {
          isAuthenticated: () => true,
          getSubject: () => mockSsoName,
          getEmail: () => null,
          startLoginSilently: () => {
            silentCalls()
            return Promise.resolve()
          },
          silentLoginPending: () => {
            pendingCalls()
            return mockSilentLogin
          }
        },
  platformOf: () => ({ name: 'platform' }),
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
  indexedDbSessionVault: () => ({}),
  readPersistentSessions: () =>
    Promise.resolve({ accounts: stored, active: stored[0]?.userId ?? null }),
  forgetPersistentSession: (_vault: unknown, userId: string) => {
    forgetCalls(userId)
    return Promise.resolve()
  },
  storePersistentSession: (...args: unknown[]) => {
    storeCalls(...args)
    return Promise.resolve()
  },
  saveActiveSession: () => Promise.resolve()
}))
jest.mock('@/adapters/matrix/sessionStore', () => ({
  isSessionValid: () => Promise.resolve(true),
  readRetryAfterSeconds: () => null,
  signOutCredentials: (...args: unknown[]) => {
    signOutCalls(...args)
    return Promise.resolve()
  }
}))

const config = { homeserverUrl: HS } as AppConfig

let api: ReturnType<typeof useSession> | null = null
const session = (): ReturnType<typeof useSession> => {
  if (!api) throw new Error('not rendered')
  return api
}
const accountsOnScreen = (): {
  userId: string
  isSupervised?: boolean
  platform: unknown
}[] => {
  const { state } = session()
  return state.status === 'ready' ? state.accounts : []
}
const wait = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 50))

beforeEach(() => {
  Object.assign(Object.getPrototypeOf(performance) as object, {
    mark: () => ({}),
    getEntriesByName: () => []
  })
})

async function boot(
  existing: MatrixCredentials[],
  { keepsCalls = false, drive = false } = {}
): Promise<void> {
  stored = existing
  jest.resetModules()
  process.env.RTL_SKIP_AUTO_CLEANUP = 'true'
  const { render } = await import('@testing-library/react')
  const { act } = await import('react')
  const { SessionProvider, useSession: useFreshSession } =
    await import('./session')
  function Watch(): null {
    api = useFreshSession()
    return null
  }
  await act(async () => {
    render(
      <SessionProvider
        config={{
          ...config,
          twakeDriveUrl: drive ? 'https://drive.test' : null
        }}
      >
        <Watch />
      </SessionProvider>
    )
    await wait()
  })
  if (keepsCalls) return
  startCalls.mockClear()
  storeCalls.mockClear()
  signOutCalls.mockClear()
  forgetCalls.mockClear()
}

const inAct = async (work: () => Promise<unknown>): Promise<void> => {
  const { act } = await import('react')
  await act(async () => {
    await work()
    await wait()
  })
}

beforeEach(() => {
  mockSsoName = null
  mockSilentLogin = Promise.resolve()
  silentCalls.mockClear()
  pendingCalls.mockClear()
  forgetCalls.mockClear()
  startCalls.mockClear()
  storeCalls.mockClear()
  signOutCalls.mockClear()
})

describe('adding a supervised bot account', () => {
  it('stores the credentials marked supervised and starts the account, with no sign-in', async () => {
    await boot([credentials('a')])

    await inAct(() => session().addSupervisedAccount(BOT))

    expect(storeCalls).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ ...BOT, isSupervised: true })
    )
    expect(startCalls).toHaveBeenCalledWith(
      expect.objectContaining({ userId: BOT.userId, isSupervised: true })
    )
    expect(signOutCalls).not.toHaveBeenCalled()
  })

  it('shows the bot as one more account, supervised, the person staying on screen', async () => {
    await boot([credentials('a')])

    await inAct(() => session().addSupervisedAccount(BOT))

    expect(
      accountsOnScreen().map(a => [a.userId, a.isSupervised === true])
    ).toEqual([
      ['@a:hs.test', false],
      [BOT.userId, true]
    ])
    expect(session().state).toMatchObject({ activeUserId: '@a:hs.test' })
  })

  it('counts toward the 5 accounts: a 6th is refused with too_many_accounts, nothing stored nor started', async () => {
    await boot(['a', 'b', 'c', 'd', 'e'].map(credentials))

    let failure: unknown = null
    await inAct(() =>
      session()
        .addSupervisedAccount(BOT)
        .catch((error: unknown) => {
          failure = error
        })
    )

    expect(failure).toMatchObject({ message: 'too_many_accounts' })
    expect(storeCalls).not.toHaveBeenCalled()
    expect(startCalls).not.toHaveBeenCalled()
  })

  it('refuses a bot already added with account_already_added', async () => {
    await boot([credentials('a'), { ...BOT, isSupervised: true }])

    let failure: unknown = null
    await inAct(() =>
      session()
        .addSupervisedAccount(BOT)
        .catch((error: unknown) => {
          failure = error
        })
    )

    expect(failure).toMatchObject({ message: 'account_already_added' })
  })

  it('starts a supervised account stored before as supervised, after a reload', async () => {
    await boot([credentials('a'), { ...BOT, isSupervised: true }], {
      keepsCalls: true
    })

    expect(startCalls).toHaveBeenCalledWith(
      expect.objectContaining({ userId: BOT.userId, isSupervised: true })
    )
  })
})

describe('removing a supervised bot account', () => {
  const remove = (userId: string): Promise<void> => {
    const method: unknown = Reflect.get(session(), 'removeSupervisedAccount')
    if (typeof method !== 'function') {
      return Promise.reject(new Error('removeSupervisedAccount is missing'))
    }
    return (method as (id: string) => Promise<void>)(userId)
  }

  it('takes it out of the accounts, and forgets its stored session', async () => {
    await boot([credentials('a'), { ...BOT, isSupervised: true }])

    await inAct(() => remove(BOT.userId))

    expect(accountsOnScreen().map(a => a.userId)).toEqual(['@a:hs.test'])
    expect(forgetCalls).toHaveBeenCalledWith(BOT.userId)
    expect(forgetCalls).not.toHaveBeenCalledWith('@a:hs.test')
    expect(session().state).toMatchObject({ activeUserId: '@a:hs.test' })
  })

  it('frees its slot: a 5th person account can then be supervised again', async () => {
    await boot([
      ...['a', 'b', 'c', 'd'].map(credentials),
      { ...BOT, isSupervised: true }
    ])
    await inAct(() => remove(BOT.userId))

    await inAct(() => session().addSupervisedAccount(BOT))

    expect(accountsOnScreen()).toHaveLength(5)
  })

  it('leaves a person account alone: it is not a bot to remove', async () => {
    await boot([credentials('a'), credentials('b')])

    await inAct(() => remove('@b:hs.test').catch(() => undefined))

    expect(accountsOnScreen().map(a => a.userId)).toEqual([
      '@a:hs.test',
      '@b:hs.test'
    ])
  })
})

describe('the workplace with a supervised bot account in the browser', () => {
  const platformOf = (userId: string): unknown =>
    accountsOnScreen().find(a => a.userId === userId)?.platform

  it('stays with the first person account when a bot was started before it', async () => {
    await boot([{ ...BOT, isSupervised: true }, credentials('a')])

    expect(platformOf('@a:hs.test')).not.toBeNull()
  })

  it('stays with a single person account signed in at the SSO under another name, with a bot stored', async () => {
    mockSsoName = 'someone-else'
    await boot([credentials('a'), { ...BOT, isSupervised: true }])

    expect(platformOf('@a:hs.test')).not.toBeNull()
  })

  it('is never the bot: its platform is none', async () => {
    await boot([{ ...BOT, isSupervised: true }, credentials('a')])

    expect(platformOf(BOT.userId)).toBeNull()
  })
})

describe('the silent sign-in of the stack at the start of the page', () => {
  afterEach(() => {
    window.history.pushState(null, '', '/')
  })

  it('starts on /intents once, before the account, and waits for it', async () => {
    window.history.pushState(null, '', '/intents')
    mockSsoName = 'a'

    let settleSignIn: () => void = () => undefined
    mockSilentLogin = new Promise<void>(resolve => {
      settleSignIn = resolve
    })

    await boot([credentials('a')], { drive: true, keepsCalls: true })

    expect(silentCalls).toHaveBeenCalledTimes(1)
    expect(silentCalls.mock.invocationCallOrder[0]).toBeLessThan(
      startCalls.mock.invocationCallOrder[0] ?? 0
    )
    expect(session().state.status).toBe('loading')

    await inAct(() => {
      settleSignIn()
      return Promise.resolve()
    })

    expect(accountsOnScreen().map(a => a.userId)).toEqual(['@a:hs.test'])
    expect(silentCalls).toHaveBeenCalledTimes(1)
  })

  it('starts nothing on /intents when no Twake Drive is configured', async () => {
    window.history.pushState(null, '', '/intents')
    mockSsoName = 'a'

    await boot([credentials('a')])

    expect(silentCalls).not.toHaveBeenCalled()
  })

  it('neither starts nor waits on the other routes', async () => {
    mockSsoName = 'a'

    await boot([credentials('a')], { drive: true })

    expect(silentCalls).not.toHaveBeenCalled()
    expect(pendingCalls).not.toHaveBeenCalled()
  })
})
