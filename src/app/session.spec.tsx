/** @jest-environment jsdom */
import { render } from '@testing-library/react'
import { act } from 'react'

import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'

import { type AppConfig } from './config'
import { type SharedSessionEvent } from './matrixWorker'
import { leaveCallsOfOthers, SessionProvider, useSession } from './session'

const HS = 'https://hs.test'
const credentials = (name: string): MatrixCredentials => ({
  homeserverUrl: HS,
  userId: `@${name}:hs.test`,
  deviceId: `D${name}`,
  accessToken: `t${name}`
})
const A = credentials('a')
const B = credentials('b')

type Listener = (userId: string, event: SharedSessionEvent) => void
let listener: Listener | null = null
let stored: MatrixCredentials[] = []
// What the worker runs
let runningNow: MatrixCredentials[] = []
// Users whose start fails
let failing = new Set<string>()
// What a failing start says
let failureMessage = 'down'
// The worker takes the call to start and never answers
let hangStart = false
// What the worker answers to the probe of the network; 'never' = no answer
let probeAnswer: boolean | 'never' = true
// The worker's running() waits for every start in flight: stuck mid-start
let runningNever = false
// running() answers after this many ms of fake time (0 = at once)
let runningDelayMs = 0
// A cold start that answers after this many ms of fake time (0 = at once)
let startDelayMs = 0
const stopAll = jest.fn<Promise<void>, []>()
// The reload of the page: one seam, `reloadPage` of `./reloadPage`
const reload = jest.fn()
// Every call of control.start, every credentials stored, every device signed out
const startCalls = jest.fn()
const storeCalls = jest.fn()
const signOutCalls = jest.fn()
const forgetCalls = jest.fn()
// What the sign-in of a new account answers
let signedIn: MatrixCredentials | null = null
// The wait for the Twake SSO: true = the page leaves for it
let ssoAnswer = (): Promise<boolean> => Promise.resolve(false)

// The User Timing jsdom lacks: on the prototype, where the fake timers of
// Jest find what they replace
beforeEach(() => {
  Object.assign(Object.getPrototypeOf(performance) as object, {
    mark: () => ({}),
    getEntriesByName: () => []
  })
})

jest.mock('./sharedSession', () => ({
  connectSharedSession: () => ({
    control: {
      running: () =>
        runningNever
          ? new Promise<MatrixCredentials[]>(() => undefined)
          : runningDelayMs > 0
            ? new Promise<MatrixCredentials[]>(resolve =>
                setTimeout(() => {
                  resolve(runningNow)
                }, runningDelayMs)
              )
            : Promise.resolve(runningNow),
      probe: () =>
        probeAnswer === 'never'
          ? new Promise<boolean>(() => undefined)
          : Promise.resolve(probeAnswer),
      stopAll: () => stopAll(),
      start: (each: MatrixCredentials) => {
        startCalls(each)
        if (hangStart) return new Promise<MatrixCredentials>(() => undefined)
        if (failing.has(each.userId))
          return Promise.reject(new Error(failureMessage))
        if (startDelayMs > 0) {
          return new Promise<MatrixCredentials>(resolve =>
            setTimeout(() => {
              resolve(each)
            }, startDelayMs)
          )
        }
        return Promise.resolve(each)
      },
      subscribeEvents: (each: Listener) => {
        listener = each
        return () => undefined
      }
    },
    servicesOf: () => ({})
  })
}))
jest.mock(
  './reloadPage',
  () => ({
    reloadPage: () => {
      reload()
    }
  }),
  {
    virtual: true
  }
)
// Leaving for the SSO: one seam, `navigatePage` of `./navigatePage`. The
// automatic redirect replaces the entry of the history, so that Back from the
// portal does not land on a page that redirects again; the button assigns
const assignPage = jest.fn<undefined, [string]>()
const replacePage = jest.fn<undefined, [string]>()
jest.mock(
  './navigatePage',
  () => ({
    assignPage: (url: string) => {
      assignPage(url)
    },
    replacePage: (url: string) => {
      replacePage(url)
    }
  }),
  { virtual: true }
)
jest.mock('./wireChatApp', () => ({
  wireChatApp: () => ({
    app: { calls: {} },
    stop: () => Promise.resolve()
  })
}))
jest.mock('./twakeSso', () => ({
  completeTwakeSso: () => Promise.resolve(),
  signInTwakeSso: () => () => ssoAnswer(),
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
  indexedDbSessionVault: () => ({}),
  readPersistentSessions: () =>
    Promise.resolve({ accounts: stored, active: stored[0]?.userId ?? null }),
  forgetPersistentSession: (...args: unknown[]) => {
    forgetCalls(...args)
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
jest.mock('@/adapters/matrix/matrixLogin', () => ({
  ...jest.requireActual<object>('@/adapters/matrix/matrixLogin'),
  loginWithPassword: () => Promise.resolve(signedIn)
}))

const config = { homeserverUrl: HS } as AppConfig

let current: {
  status: string
  endedUserId?: string
  activeUserId?: string
  accounts?: unknown[]
} = {
  status: 'loading'
}

function Probe(): null {
  current = useSession().state as typeof current
  return null
}

const wait = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 50))

describe('the accounts of the page', () => {
  it('says which account could not start, and restarts when the last two end together', async () => {
    const C = credentials('c')
    stored = [A, B, C]
    failing = new Set([C.userId])
    await act(async () => {
      render(
        <SessionProvider config={config}>
          <Probe />
        </SessionProvider>
      )
      await wait()
    })

    // The one that failed is said like one the server ended; the others run
    expect(current).toMatchObject({ status: 'ready', endedUserId: C.userId })
    expect(current.accounts).toHaveLength(2)

    // An account another tab started joins this page, in the background
    const D = credentials('d')
    runningNow = [D]
    await act(async () => {
      listener?.(D.userId, 'started')
      await wait()
    })
    expect(current.accounts).toHaveLength(3)
    expect(current.activeUserId).toBe(A.userId)

    await act(async () => {
      listener?.(A.userId, 'signed-out')
      listener?.(B.userId, 'signed-out')
      listener?.(D.userId, 'signed-out')
      await wait()
    })

    // The last one restarted the page, as the single-account path does; the
    // state of the render, late, saw two accounts for both
    expect(sessionStorage.getItem('twake-chat.no-auto-sign-in')).toBe('1')
  })
})

describe('changing account', () => {
  type FakeAccount = Parameters<typeof leaveCallsOfOthers>[0][number] & {
    leave: jest.Mock
  }
  const account = (userId: string, roomId: string | null): FakeAccount => {
    const leave = jest.fn(() => Promise.resolve())
    return {
      userId,
      leave,
      app: { calls: { callControls: { currentRoomId: () => roomId, leave } } }
    }
  }

  it('ends the call of the account left, never that of the account opened', () => {
    const left = account('@left', '!a')
    const opened = account('@opened', '!b')
    const idle = account('@idle', null)
    leaveCallsOfOthers([left, opened, idle], '@opened')
    expect(left.leave).toHaveBeenCalledTimes(1)
    expect(opened.leave).not.toHaveBeenCalled()
    expect(idle.leave).not.toHaveBeenCalled()
  })
})

// Issue #1210: the shared worker lost its network but still reports a
// running session, and every new tab reused it and sat on the splash
describe('a shared worker that lost its network', () => {
  const GENERATION_KEY = 'twake-chat-worker-generation'
  const realFetch = globalThis.fetch
  let pageFetch: jest.MockedFunction<typeof fetch>

  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    stored = [A]
    runningNow = [A]
    failing = new Set()
    failureMessage = 'down'
    forgetCalls.mockClear()
    probeAnswer = true
    hangStart = false
    runningNever = false
    runningDelayMs = 0
    startDelayMs = 0
    startCalls.mockClear()
    storeCalls.mockClear()
    signOutCalls.mockClear()
    signedIn = null
    stopAll.mockResolvedValue(undefined)
    pageFetch = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
    pageFetch.mockResolvedValue({ ok: true, status: 200 } as Response)
    globalThis.fetch = pageFetch
    listener = null
  })
  afterEach(() => {
    jest.useRealTimers()
    globalThis.fetch = realFetch
  })

  // A fresh module each time: the page boots once per load
  async function boot(): Promise<{
    state: () => typeof current
    api: () => ReturnType<typeof useSession>
  }> {
    jest.resetModules()
    // Its auto cleanup registers hooks, which a running test cannot
    process.env.RTL_SKIP_AUTO_CLEANUP = 'true'
    const { render, act } = await import('@testing-library/react')
    const { SessionProvider: Provider, useSession: useFreshSession } =
      await import('./session')
    let latest: typeof current = { status: 'loading' }
    let latestApi: ReturnType<typeof useSession> | null = null
    function Watch(): null {
      latestApi = useFreshSession()
      latest = latestApi.state as typeof current
      return null
    }
    act(() => {
      render(
        <Provider config={config}>
          <Watch />
        </Provider>
      )
    })
    // After the render: the timeouts of the page exist only by now
    await act(async () => {
      await jest.advanceTimersByTimeAsync(90_000)
    })
    return {
      state: () => latest,
      api: () => {
        if (!latestApi) throw new Error('not rendered')
        return latestApi
      }
    }
  }

  it('stops the worker, starts a new one and reloads when the worker cannot reach the server but the page can', async () => {
    jest.useFakeTimers()
    probeAnswer = false
    await boot()
    expect(stopAll).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(GENERATION_KEY)).toBe('1')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  // One recovery per tab session: a new worker that is dead too (a proxy that
  // blocks worker requests only) must not make the page reload forever
  const RECOVERED_KEY = 'twake-chat-worker-recovered'

  it('marks the tab session as recovered just before its one recovery reload', async () => {
    jest.useFakeTimers()
    probeAnswer = false
    await boot()
    expect(sessionStorage.getItem(RECOVERED_KEY)).not.toBeNull()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does not recover twice: a dead probe after a recovery lets the boot go on', async () => {
    jest.useFakeTimers()
    sessionStorage.setItem(RECOVERED_KEY, '1')
    probeAnswer = false
    const { state } = await boot()
    expect(stopAll).not.toHaveBeenCalled()
    expect(localStorage.getItem(GENERATION_KEY)).toBeNull()
    expect(reload).not.toHaveBeenCalled()
    expect(state().status).not.toBe('loading')
    expect(['ready', 'signed-out']).toContain(state().status)
  })

  it('clears the recovery mark on a healthy boot and sets nothing', async () => {
    jest.useFakeTimers()
    probeAnswer = true
    await boot()
    expect(sessionStorage.getItem(RECOVERED_KEY)).toBeNull()
    sessionStorage.setItem(RECOVERED_KEY, '1')
    await boot()
    expect(sessionStorage.getItem(RECOVERED_KEY)).toBeNull()
  })

  it('treats a worker that never answers the probe as dead', async () => {
    jest.useFakeTimers()
    probeAnswer = 'never'
    await boot()
    expect(stopAll).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(GENERATION_KEY)).toBe('1')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('leaves a healthy worker alone and opens the app', async () => {
    jest.useFakeTimers()
    probeAnswer = true
    const { state } = await boot()
    expect(state().status).toBe('ready')
    expect(stopAll).not.toHaveBeenCalled()
    expect(localStorage.getItem(GENERATION_KEY)).toBeNull()
    expect(reload).not.toHaveBeenCalled()
  })

  it('does not blame the worker when the page cannot reach the server either', async () => {
    jest.useFakeTimers()
    probeAnswer = false
    pageFetch.mockRejectedValue(new TypeError('Failed to fetch'))
    await boot()
    expect(stopAll).not.toHaveBeenCalled()
    expect(localStorage.getItem(GENERATION_KEY)).toBeNull()
    expect(reload).not.toHaveBeenCalled()
  })

  it('does not probe a worker that runs no session of the page', async () => {
    jest.useFakeTimers()
    runningNow = []
    probeAnswer = false
    await boot()
    expect(stopAll).not.toHaveBeenCalled()
    expect(reload).not.toHaveBeenCalled()
  })

  it('ends on a message instead of the splash when the only account cannot start', async () => {
    jest.useFakeTimers()
    failing = new Set([A.userId])
    const { state } = await boot()
    expect(state().status).toBe('signed-out')
  })

  it('ends on a message instead of the splash when the worker never answers a start', async () => {
    jest.useFakeTimers()
    hangStart = true
    const { state } = await boot()
    expect(state()).toMatchObject({ status: 'signed-out' })
    expect(state().status).toBe('signed-out')
  })

  it('recovers like a dead worker when running() never answers, its probe fails and the page reaches the server', async () => {
    jest.useFakeTimers()
    runningNever = true
    probeAnswer = false
    await boot()
    expect(stopAll).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(GENERATION_KEY)).toBe('1')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('ends the boot in a terminal state when running() never answers and the page cannot reach the server', async () => {
    jest.useFakeTimers()
    runningNever = true
    probeAnswer = false
    pageFetch.mockRejectedValue(new TypeError('Failed to fetch'))
    const { state } = await boot()
    expect(state().status).not.toBe('loading')
    expect(reload).not.toHaveBeenCalled()
  })

  it('does not hang nor blame the worker when the page fetch never answers', async () => {
    jest.useFakeTimers()
    probeAnswer = false
    pageFetch.mockImplementation(() => new Promise<Response>(() => undefined))
    const { state } = await boot()
    expect(stopAll).not.toHaveBeenCalled()
    expect(localStorage.getItem(GENERATION_KEY)).toBeNull()
    expect(reload).not.toHaveBeenCalled()
    expect(['ready', 'signed-out']).toContain(state().status)
  })

  it('recovers when the dead probe is confirmed by a page fetch that answers within the bound', async () => {
    jest.useFakeTimers()
    probeAnswer = false
    pageFetch.mockImplementation(
      () =>
        new Promise<Response>(resolve =>
          setTimeout(() => {
            resolve({ ok: true, status: 200 } as Response)
          }, 3000)
        )
    )
    await boot()
    expect(stopAll).toHaveBeenCalledTimes(1)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('still opens the app when a cold start answers after 25 s', async () => {
    jest.useFakeTimers()
    startDelayMs = 25_000
    const { state } = await boot()
    expect(state().status).toBe('ready')
  })

  // A silent running() waits for every start in flight: it proves nothing
  it('still opens the app when running() is silent, the probe answers and the start answers after 25 s', async () => {
    jest.useFakeTimers()
    runningNever = true
    probeAnswer = true
    startDelayMs = 25_000
    const { state } = await boot()
    expect(state().status).toBe('ready')
    expect(stopAll).not.toHaveBeenCalled()
    expect(localStorage.getItem(GENERATION_KEY)).toBeNull()
    expect(reload).not.toHaveBeenCalled()
  })

  it('ends signed out with chat_start_failed, no recovery, when running() is silent, the probe answers and the start never does', async () => {
    jest.useFakeTimers()
    runningNever = true
    probeAnswer = true
    hangStart = true
    const { state } = await boot()
    expect(state()).toMatchObject({
      status: 'signed-out',
      error: 'chat_start_failed'
    })
    expect(stopAll).not.toHaveBeenCalled()
    expect(localStorage.getItem(GENERATION_KEY)).toBeNull()
    expect(reload).not.toHaveBeenCalled()
  })

  it('starts nothing after a recovery reload', async () => {
    jest.useFakeTimers()
    probeAnswer = false
    await boot()
    expect(reload).toHaveBeenCalledTimes(1)
    expect(startCalls).not.toHaveBeenCalled()
  })

  it('stops nothing and does not reload when the tab refuses to remember the recovery', async () => {
    jest.useFakeTimers()
    probeAnswer = false
    const refuse = jest
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('QuotaExceededError')
      })
    try {
      await boot()
    } finally {
      refuse.mockRestore()
    }
    expect(stopAll).not.toHaveBeenCalled()
    expect(localStorage.getItem(GENERATION_KEY)).toBeNull()
    expect(reload).not.toHaveBeenCalled()
  })

  it('refuses a new account with chat_start_failed, signing out its new device and storing and starting nothing, while running() is silent', async () => {
    jest.useFakeTimers()
    const { api } = await boot()
    const C = credentials('c')
    signedIn = C
    runningNever = true
    startCalls.mockClear()
    storeCalls.mockClear()
    signOutCalls.mockClear()
    let failure: unknown = null
    await act(async () => {
      const added = api()
        .addAccountWithPassword(
          { homeserverUrl: HS, user: C.userId } as never,
          C.userId,
          'pw'
        )
        .catch((error: unknown) => {
          failure = error
        })
      // A sign-in during another tab's slow start waits for it: not refused yet
      await jest.advanceTimersByTimeAsync(30_000)
      expect(signOutCalls).not.toHaveBeenCalled()
      await jest.advanceTimersByTimeAsync(60_000)
      await added
    })
    expect(failure).toMatchObject({ message: 'chat_start_failed' })
    expect(startCalls).not.toHaveBeenCalled()
    expect(storeCalls).not.toHaveBeenCalled()
    // The sign-in just created a new device: only that one is signed out
    expect(signOutCalls).toHaveBeenCalledTimes(1)
    expect(signOutCalls).toHaveBeenCalledWith(C)
  })

  it('joins the session of another tab whose running() answers after 25 s, signing out its new device once and never storing the new credentials', async () => {
    jest.useFakeTimers()
    const { api } = await boot()
    const C = credentials('c')
    signedIn = C
    // The other tab holds the same account under another device
    const LIVE = { ...C, deviceId: 'Dlive', accessToken: 'tlive' }
    runningNow = [LIVE]
    runningDelayMs = 25_000
    startCalls.mockClear()
    storeCalls.mockClear()
    signOutCalls.mockClear()
    let failure: unknown = null
    await act(async () => {
      const added = api()
        .addAccountWithPassword(
          { homeserverUrl: HS, user: C.userId } as never,
          C.userId,
          'pw'
        )
        .catch((error: unknown) => {
          failure = error
        })
      await jest.advanceTimersByTimeAsync(25_000)
      await added
    })
    expect(failure).toBeNull()
    expect(startCalls).toHaveBeenCalledWith(LIVE)
    // Joining may rewrite the live session, never the credentials of the sign-in
    expect(storeCalls).not.toHaveBeenCalledWith(expect.objectContaining(C))
    expect(storeCalls.mock.calls.flat()).not.toContainEqual(C)
    expect(signOutCalls).toHaveBeenCalledTimes(1)
    expect(signOutCalls).toHaveBeenCalledWith(C)
  })

  // A worker born dead: nothing runs, its fetches reject, so the start fails
  // at once; a reload keeps it while another tab holds it
  describe('when the start of the only account fails', () => {
    const KEY = 'twake-chat-worker-recovered'
    const expectSignedOutWithError = (s: { status: string }): void => {
      expect(s).toMatchObject({
        status: 'signed-out',
        error: 'chat_start_failed'
      })
    }
    beforeEach(() => {
      jest.useFakeTimers()
      runningNow = []
      failing = new Set([A.userId])
    })

    it('recovers like a dead worker when its probe says it cannot reach the server but the page can', async () => {
      probeAnswer = false
      await boot()
      expect(stopAll).toHaveBeenCalledTimes(1)
      expect(localStorage.getItem(GENERATION_KEY)).toBe('1')
      expect(sessionStorage.getItem(KEY)).not.toBeNull()
      expect(reload).toHaveBeenCalledTimes(1)
    })

    it('only shows the error when the worker is healthy', async () => {
      probeAnswer = true
      const { state } = await boot()
      expect(stopAll).not.toHaveBeenCalled()
      expect(localStorage.getItem(GENERATION_KEY)).toBeNull()
      expect(reload).not.toHaveBeenCalled()
      expectSignedOutWithError(state())
    })

    it('only shows the error when the page cannot reach the server either', async () => {
      probeAnswer = false
      pageFetch.mockRejectedValue(new TypeError('Failed to fetch'))
      const { state } = await boot()
      expect(stopAll).not.toHaveBeenCalled()
      expect(localStorage.getItem(GENERATION_KEY)).toBeNull()
      expect(reload).not.toHaveBeenCalled()
      expectSignedOutWithError(state())
    })

    it('only shows the error when this tab session already recovered once', async () => {
      sessionStorage.setItem(KEY, '1')
      probeAnswer = false
      const { state } = await boot()
      expect(stopAll).not.toHaveBeenCalled()
      expect(localStorage.getItem(GENERATION_KEY)).toBeNull()
      expect(reload).not.toHaveBeenCalled()
      expectSignedOutWithError(state())
    })
  })

  // D124: another build took the keys store while this worker started the
  // client; the worker stops it and the tabs reload into the new build
  describe('when the start fails because another build took the keys store', () => {
    const KEY = 'twake-chat-worker-recovered'
    beforeEach(() => {
      jest.useFakeTimers()
      failureMessage = 'keys_store_taken'
    })

    it('reloads the only account once, never shows signed out, and leaves the worker alone', async () => {
      runningNow = []
      failing = new Set([A.userId])
      const { state } = await boot()
      expect(reload).toHaveBeenCalledTimes(1)
      expect(state().status).not.toBe('signed-out')
      expect(stopAll).not.toHaveBeenCalled()
      expect(localStorage.getItem(GENERATION_KEY)).toBeNull()
      expect(sessionStorage.getItem(KEY)).toBeNull()
    })

    it('reloads with several accounts, without presenting the account as signed out or forgetting its session', async () => {
      stored = [A, B]
      runningNow = []
      failing = new Set([B.userId])
      const { state } = await boot()
      expect(reload).toHaveBeenCalledTimes(1)
      expect(state().status).not.toBe('signed-out')
      expect(state().endedUserId).toBeUndefined()
      expect(forgetCalls).not.toHaveBeenCalled()
      expect(signOutCalls).not.toHaveBeenCalled()
      expect(stopAll).not.toHaveBeenCalled()
      expect(localStorage.getItem(GENERATION_KEY)).toBeNull()
    })
  })
})

describe('leaving for the SSO', () => {
  const SSO = `${HS}/_matrix/client/v3/login/sso/redirect?redirectUrl=`

  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    stored = []
    runningNow = []
    failing = new Set()
    signedIn = null
    assignPage.mockClear()
    replacePage.mockClear()
    listener = null
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  async function boot(): Promise<() => ReturnType<typeof useSession>> {
    jest.resetModules()
    process.env.RTL_SKIP_AUTO_CLEANUP = 'true'
    const { render: renderFresh, act: actFresh } =
      await import('@testing-library/react')
    const { SessionProvider: Provider, useSession: useFreshSession } =
      await import('./session')
    let latestApi: ReturnType<typeof useSession> | null = null
    function Watch(): null {
      latestApi = useFreshSession()
      return null
    }
    actFresh(() => {
      renderFresh(
        <Provider config={config}>
          <Watch />
        </Provider>
      )
    })
    await actFresh(async () => {
      await jest.advanceTimersByTimeAsync(1_000)
    })
    return () => {
      if (!latestApi) throw new Error('not rendered')
      return latestApi
    }
  }

  it('a first visit goes to the SSO by replacing its entry of the history', async () => {
    await boot()
    expect(replacePage).toHaveBeenCalledTimes(1)
    expect(replacePage.mock.calls[0]?.[0]).toContain(SSO)
    expect(assignPage).not.toHaveBeenCalled()
  })

  it('the sign-in button, after a sign-out on purpose, keeps its entry and assigns', async () => {
    sessionStorage.setItem('twake-chat.no-auto-sign-in', '1')
    const api = await boot()
    expect(replacePage).not.toHaveBeenCalled()
    expect(assignPage).not.toHaveBeenCalled()
    api().signIn()
    expect(assignPage).toHaveBeenCalledTimes(1)
    expect(assignPage.mock.calls[0]?.[0]).toContain(SSO)
    expect(replacePage).not.toHaveBeenCalled()
  })
})

// The time to the room list (`room_list`) split in three: the start of the
// accounts, the wait for the Twake SSO (D511), the first rooms. Two marks,
// set once per page, say where the first two end
describe('the marks of the start of the page', () => {
  const ACCOUNTS_STARTED = 'twake-chat:accounts-started'
  const SESSION_READY = 'twake-chat:session-ready'
  const realFetch = globalThis.fetch
  let marks: { name: string; startTime: number }[] = []
  const names = (): string[] => marks.map(mark => mark.name)
  const timeOf = (name: string): number =>
    marks.find(mark => mark.name === name)?.startTime ?? NaN

  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    stored = [A]
    runningNow = [A]
    failing = new Set()
    probeAnswer = true
    hangStart = false
    runningNever = false
    runningDelayMs = 0
    startDelayMs = 0
    signedIn = null
    listener = null
    replacePage.mockClear()
    globalThis.fetch = jest
      .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
      .mockResolvedValue({ ok: true, status: 200 } as Response)
    jest.useFakeTimers()
    marks = []
    // The fake timers put another `performance` in place: after them
    Object.assign(performance, {
      mark: (name: string) => {
        const mark = { name, startTime: performance.now() }
        marks.push(mark)
        return mark
      },
      getEntriesByName: (name: string) =>
        marks.filter(mark => mark.name === name)
    })
  })
  afterEach(() => {
    ssoAnswer = () => Promise.resolve(false)
    jest.useRealTimers()
    globalThis.fetch = realFetch
  })

  /** The SSO answers `isLeaving` this many ms after the page waits for it. */
  const ssoAnswersAfter = (ms: number, isLeaving: boolean): void => {
    ssoAnswer = () =>
      new Promise(resolve => {
        setTimeout(() => {
          resolve(isLeaving)
        }, ms)
      })
  }

  // A fresh module each time: the page boots once per load
  async function load(): Promise<{
    state: () => typeof current
    advance: (ms: number) => Promise<void>
  }> {
    jest.resetModules()
    process.env.RTL_SKIP_AUTO_CLEANUP = 'true'
    const { render: renderFresh, act: actFresh } =
      await import('@testing-library/react')
    const { StrictMode } = await import('react')
    const { SessionProvider: Provider, useSession: useFreshSession } =
      await import('./session')
    let latest: typeof current = { status: 'loading' }
    function Watch(): null {
      latest = useFreshSession().state as typeof current
      return null
    }
    // StrictMode, as in development: the effects run twice
    actFresh(() => {
      renderFresh(
        <StrictMode>
          <Provider config={config}>
            <Watch />
          </Provider>
        </StrictMode>
      )
    })
    return {
      state: () => latest,
      advance: ms =>
        actFresh(async () => {
          await jest.advanceTimersByTimeAsync(ms)
        })
    }
  }

  it('marks the accounts started only once they have started', async () => {
    runningNow = []
    startDelayMs = 5_000
    const page = await load()

    await page.advance(4_000)
    expect(names()).toEqual([])

    await page.advance(2_000)
    expect(names()).toContain(ACCOUNTS_STARTED)
  })

  it('marks the session ready after the answer of the SSO, not before', async () => {
    ssoAnswersAfter(2_000, false)
    const page = await load()

    await page.advance(1_000)
    expect(names()).toEqual([ACCOUNTS_STARTED])

    await page.advance(5_000)
    expect(page.state().status).toBe('ready')
    expect(names()).toEqual([ACCOUNTS_STARTED, SESSION_READY])
    // The time between the two is the wait for the SSO
    expect(timeOf(SESSION_READY) - timeOf(ACCOUNTS_STARTED)).toBeCloseTo(2_000)
  })

  it('never marks the session ready when the page leaves for the SSO', async () => {
    ssoAnswersAfter(2_000, true)
    const page = await load()

    await page.advance(90_000)

    expect(page.state().status).toBe('loading')
    expect(names()).toEqual([ACCOUNTS_STARTED])
  })

  it('marks both when no account of the page waits for the SSO', async () => {
    // An account of another homeserver alone: the Twake SSO is not asked
    const elsewhere = { ...A, homeserverUrl: 'https://elsewhere.test' }
    stored = [elsewhere]
    runningNow = [elsewhere]
    const page = await load()

    await page.advance(90_000)

    expect(page.state().status).toBe('ready')
    expect(names()).toEqual([ACCOUNTS_STARTED, SESSION_READY])
  })

  it('marks each once for the page, whatever the accounts, even one that joins later', async () => {
    stored = [A, B]
    runningNow = [A, B]
    const page = await load()
    await page.advance(90_000)
    expect(page.state().accounts).toHaveLength(2)

    const C = credentials('c')
    runningNow = [A, B, C]
    listener?.(C.userId, 'started')
    await page.advance(1_000)

    expect(page.state().accounts).toHaveLength(3)
    expect(names()).toEqual([ACCOUNTS_STARTED, SESSION_READY])
  })
})

// chat-ng, 2026-11-21: the browser wiped every IndexedDB of the app (keys,
// session, search index) under a running session, on a disk nearly full. A
// page may ask the browser to keep its storage: the app asks once per page
// load, once an account is signed in, and goes on whatever the answer
describe('asking the browser to keep the storage of the app', () => {
  const realFetch = globalThis.fetch
  let persist: jest.Mock<Promise<boolean>, []>
  const offerStorage = (storage: unknown): void => {
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: storage
    })
  }

  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    stored = [A]
    runningNow = [A]
    failing = new Set()
    probeAnswer = true
    hangStart = false
    runningNever = false
    runningDelayMs = 0
    startDelayMs = 0
    signedIn = null
    listener = null
    replacePage.mockClear()
    globalThis.fetch = jest
      .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
      .mockResolvedValue({ ok: true, status: 200 } as Response)
    persist = jest.fn<Promise<boolean>, []>().mockResolvedValue(true)
    offerStorage({ persist })
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
    globalThis.fetch = realFetch
    Reflect.deleteProperty(navigator, 'storage')
  })

  // A fresh module each time: the page boots once per load
  async function boot(): Promise<() => typeof current> {
    jest.resetModules()
    process.env.RTL_SKIP_AUTO_CLEANUP = 'true'
    const { render: renderFresh, act: actFresh } =
      await import('@testing-library/react')
    const { SessionProvider: Provider, useSession: useFreshSession } =
      await import('./session')
    let latest: typeof current = { status: 'loading' }
    function Watch(): null {
      latest = useFreshSession().state as typeof current
      return null
    }
    actFresh(() => {
      renderFresh(
        <Provider config={config}>
          <Watch />
        </Provider>
      )
    })
    await actFresh(async () => {
      await jest.advanceTimersByTimeAsync(90_000)
    })
    return () => latest
  }

  it('asks once when the page opens signed in', async () => {
    const state = await boot()

    expect(state().status).toBe('ready')
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('asks once for the page, not once per account', async () => {
    stored = [A, B]
    runningNow = [A, B]

    const state = await boot()

    expect(state().accounts).toHaveLength(2)
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('does not ask again when another account joins the page', async () => {
    const state = await boot()
    runningNow = [A, B]
    const { act: actFresh } = await import('@testing-library/react')
    await actFresh(async () => {
      listener?.(B.userId, 'started')
      await jest.advanceTimersByTimeAsync(1_000)
    })

    expect(state().accounts).toHaveLength(2)
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('asks nothing while nobody is signed in', async () => {
    stored = []
    runningNow = []

    const state = await boot()

    expect(state().status).not.toBe('ready')
    expect(persist).not.toHaveBeenCalled()
  })

  it('opens the app the same when the browser says no', async () => {
    const kept = (await boot())()
    persist.mockClear()
    persist.mockResolvedValue(false)

    const refused = (await boot())()

    expect(refused.status).toBe('ready')
    expect(JSON.stringify(refused)).toBe(JSON.stringify(kept))
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('opens the app when the browser fails to answer, leaving no error behind', async () => {
    persist.mockRejectedValue(new DOMException('no', 'InvalidStateError'))

    const state = await boot()
    // Jest fails a test that leaves a rejection without a handler, which
    // Node tells a turn of its loop later
    jest.useRealTimers()
    await new Promise(resolve => setTimeout(resolve, 20))

    expect(persist).toHaveBeenCalledTimes(1)
    expect(state().status).toBe('ready')
  })

  it.each([
    ['has no storage API', undefined],
    ['has a storage API that cannot persist', {}]
  ])('opens the app in a browser that %s', async (_case, storage) => {
    offerStorage(storage)

    const state = await boot()

    expect(state().status).toBe('ready')
  })
})
