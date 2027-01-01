/** @jest-environment jsdom */
import {
  readDeviceId,
  type MatrixCredentials
} from '@/adapters/matrix/matrixLogin'
import { STORAGE_KEYS } from '@/domain/extensions'

import { type AppConfig } from './config'
import { type SharedSessionEvent } from './matrixWorker'
import { type SessionState } from './sessionMachine'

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
let startedElsewhere: MatrixCredentials[] = []
let rendered: SessionState[] = []
let silentLogin: Promise<void> | null = null
const replaced = jest.fn()
let hasSharedWorker = true
const reload = jest.fn()
let starts = 0
let release: () => void = () => undefined
let workerAnswers: 'at-once' | 'never' | number = 'at-once'
function answer<T>(value: T): Promise<T> {
  if (workerAnswers === 'never') return new Promise<T>(() => undefined)
  const delay = workerAnswers === 'at-once' ? 0 : workerAnswers
  if (delay === 0) return Promise.resolve(value)
  return new Promise<T>(resolve => {
    setTimeout(() => {
      resolve(value)
    }, delay)
  })
}

interface FakeCall {
  roomId: string | null
  frameRoomId: string | null
  listeners: Set<() => void>
}
let call: FakeCall = { roomId: null, frameRoomId: null, listeners: new Set() }
const subscribeCall = (each: () => void): (() => void) => {
  call.listeners.add(each)
  return () => call.listeners.delete(each)
}
const watches: { onClosed?: () => void }[] = []

let reporting: { answer: Promise<void> } = { answer: Promise.resolve() }

jest.mock('./sharedSession', () => ({
  connectSharedSession: () =>
    hasSharedWorker
      ? {
          control: {
            prepare: () => Promise.resolve(),
            running: () => {
              return answer([...stored, ...startedElsewhere])
            },
            probe: () => answer(true),
            stopAll: () => answer(undefined),
            start: (each: MatrixCredentials) => {
              starts++
              return Promise.resolve(each)
            },
            subscribeEvents: (each: Listener) => {
              listener = each
              return () => undefined
            }
          },
          servicesOf: () => ({})
        }
      : null
}))
jest.mock('./matrixSession', () => ({
  openDeviceSearchIndex: () => Promise.resolve({}),
  startMatrixServices: () =>
    Promise.resolve({
      session: { stop: () => undefined, subscribeEnd: () => () => undefined }
    })
}))
jest.mock(
  './keysStoreWatch',
  () => ({
    watchKeysStore: (deps: { onClosed?: () => void }) => {
      watches.push(deps)
      return () => undefined
    }
  }),
  { virtual: true }
)
jest.mock('./errorReporting', () => ({
  reportDiagnostic: () => undefined,
  flushErrorReporting: () => reporting.answer
}))
jest.mock('./reloadPage', () => ({
  reloadPage: () => {
    reload()
  }
}))
jest.mock('./navigatePage', () => ({
  assignPage: () => undefined,
  replacePage: (url: string) => {
    replaced(url)
  }
}))
jest.mock('./wireChatApp', () => ({
  wireChatApp: () => ({
    app: {
      calls: {
        callControls: {
          currentRoomId: () => call.roomId,
          frameRoomId: () => call.frameRoomId,
          subscribe: subscribeCall,
          subscribeMembers: subscribeCall,
          leave: () => Promise.resolve()
        }
      }
    },
    stop: () => Promise.resolve()
  })
}))
jest.mock('./twakeSso', () => ({
  completeTwakeSso: () => Promise.resolve(),
  signInTwakeSso: () => () => Promise.resolve(false),
  twakeSsoOf: () =>
    silentLogin && {
      isAuthenticated: () => false,
      getSubject: () => null,
      getEmail: () => null,
      silentLoginPending: () => silentLogin
    },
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
    Promise.resolve({
      accounts: [...stored],
      active: stored[0]?.userId ?? null
    }),
  forgetPersistentSession: (_vault: unknown, userId: string) => {
    stored = stored.filter(each => each.userId !== userId)
    return Promise.resolve()
  },
  storePersistentSession: (_vault: unknown, added: MatrixCredentials) =>
    new Promise<void>(resolve => {
      release = () => {
        stored = [...stored.filter(each => each.userId !== added.userId), added]
        resolve()
      }
    }),
  saveActiveSession: () => Promise.resolve()
}))
jest.mock('@/adapters/matrix/sessionStore', () => ({
  isSessionValid: () => Promise.resolve(true),
  readRetryAfterSeconds: () => null,
  signOutCredentials: () => Promise.resolve()
}))

const config = { homeserverUrl: HS } as AppConfig
const SECOND = 1000

beforeEach(() => {
  jest.useFakeTimers()
  Object.assign(performance, { mark: () => ({}), getEntriesByName: () => [] })
  localStorage.clear()
  sessionStorage.clear()
  stored = [A]
  startedElsewhere = []
  rendered = []
  silentLogin = null
  hasSharedWorker = true
  workerAnswers = 'at-once'
  starts = 0
  listener = null
  call = { roomId: null, frameRoomId: null, listeners: new Set() }
  reporting = { answer: Promise.resolve() }
  globalThis.fetch = jest
    .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
    .mockResolvedValue({ ok: true, status: 200 } as Response)
})
afterEach(() => {
  jest.restoreAllMocks()
  jest.useRealTimers()
})

async function bootWhileStartingIsNotDone(): Promise<
  (ms: number) => Promise<void>
> {
  jest.resetModules()
  process.env.RTL_SKIP_AUTO_CLEANUP = 'true'
  const { render, act } = await import('@testing-library/react')
  const { SessionProvider, useSession } = await import('./session')
  function Watch(): null {
    rendered.push(useSession().state)
    return null
  }
  act(() => {
    render(
      <SessionProvider config={config}>
        <Watch />
      </SessionProvider>
    )
  })
  const later = async (ms: number): Promise<void> => {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(ms)
    })
  }
  await later(SECOND)
  expect(starts).toBe(1)
  return later
}

describe('the worker ends the account while the page is still starting it', () => {
  it('reloads when the account is taken over after the worker answered the start', async () => {
    const later = await bootWhileStartingIsNotDone()

    listener?.(A.userId, 'taken-over')
    await later(SECOND)

    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does not start the account twice when the worker announces it started meanwhile', async () => {
    const later = await bootWhileStartingIsNotDone()

    listener?.(A.userId, 'started')
    await later(SECOND)
    release()
    await later(SECOND)

    expect(starts).toBe(1)
  })
})

const stateOnScreen = (): SessionState | undefined => rendered.at(-1)
const idsOf = (state: SessionState | undefined): string[] =>
  state?.status === 'ready' ? state.accounts.map(each => each.userId) : []
const keptAccounts = (): string[] => stored.map(each => each.userId)
const deviceKept = (who: MatrixCredentials): string | null =>
  readDeviceId(localStorage, who)
const flag = (key: 'sessionEnded' | 'noAutoSignIn'): string | null =>
  sessionStorage.getItem(STORAGE_KEYS[key])

async function settleStart(
  later: (ms: number) => Promise<void>
): Promise<void> {
  release()
  await later(SECOND)
}

describe('the server ends the only account while the page is still starting it', () => {
  it.each([
    ['hard', '1'],
    ['signed-out', null]
  ] as const)(
    'forgets it and its device after a %s end, and leaves the page for home once the start settles',
    async (reason, sessionEnded) => {
      const later = await bootWhileStartingIsNotDone()

      listener?.(A.userId, reason)
      await later(SECOND)
      await settleStart(later)

      expect(keptAccounts()).toEqual([])
      expect(deviceKept(A)).toBeNull()
      expect(flag('sessionEnded')).toBe(sessionEnded)
      expect(flag('noAutoSignIn')).toBe('1')
      expect(replaced).not.toHaveBeenCalled()
    }
  )

  it('sends it to the SSO again after a soft end, on the same device', async () => {
    const later = await bootWhileStartingIsNotDone()

    listener?.(A.userId, 'soft')
    await later(SECOND)
    await settleStart(later)

    expect(keptAccounts()).toEqual([])
    expect(deviceKept(A)).toBe(A.deviceId)
    expect(replaced).toHaveBeenCalledTimes(1)
    expect(replaced).toHaveBeenCalledWith(expect.stringContaining(HS))
    expect(flag('sessionEnded')).toBeNull()
  })

  it('is not lost on /intents, while the page still waits for the silent sign-in', async () => {
    window.history.pushState(null, '', '/intents')
    let settleSignIn: () => void = () => undefined
    silentLogin = new Promise<void>(resolve => {
      settleSignIn = resolve
    })
    const later = await bootWhileStartingIsNotDone()
    await settleStart(later)

    listener?.(A.userId, 'hard')
    await later(SECOND)
    settleSignIn()
    await later(SECOND)
    window.history.pushState(null, '', '/')

    expect(keptAccounts()).toEqual([])
    expect(flag('sessionEnded')).toBe('1')
  })
})

describe('the server ends one of two accounts while the page is still starting it', () => {
  it.each([
    ['first', A, B],
    ['second', B, A]
  ])(
    'drops the %s one and keeps the other ready, with no sign-in page',
    async (_position, ended, other) => {
      stored = [A, B]
      const later = await bootWhileStartingIsNotDone()
      if (ended === B) await settleStart(later)

      listener?.(ended.userId, 'hard')
      await later(SECOND)
      await settleStart(later)
      if (ended === A) await settleStart(later)

      expect(idsOf(stateOnScreen())).toEqual([other.userId])
      expect(stateOnScreen()).toMatchObject({
        activeUserId: other.userId,
        endedUserId: ended.userId
      })
      expect(keptAccounts()).toEqual([other.userId])
      expect(deviceKept(ended)).toBeNull()
      expect(flag('noAutoSignIn')).toBeNull()
      expect(replaced).not.toHaveBeenCalled()
    }
  )

  it('never shows an account started by another tab and ended during its start here', async () => {
    const later = await bootWhileStartingIsNotDone()
    await settleStart(later)
    startedElsewhere = [B]

    listener?.(B.userId, 'started')
    await later(SECOND)
    expect(starts).toBe(2)
    listener?.(B.userId, 'hard')
    await later(SECOND)
    await settleStart(later)

    expect(rendered.flatMap(idsOf)).not.toContain(B.userId)
    expect(idsOf(stateOnScreen())).toEqual([A.userId])
    expect(keptAccounts()).toEqual([A.userId])
  })
})
