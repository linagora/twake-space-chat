/** @jest-environment jsdom */
import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'

import { type AppConfig } from './config'
import { type SharedSessionEvent } from './matrixWorker'

const HS = 'https://hs.test'
const credentials = (name: string): MatrixCredentials => ({
  homeserverUrl: HS,
  userId: `@${name}:hs.test`,
  deviceId: `D${name}`,
  accessToken: `t${name}`
})
const A = credentials('a')

type Listener = (userId: string, event: SharedSessionEvent) => void
let listener: Listener | null = null
let stored: MatrixCredentials[] = []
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
            running: () => {
              return answer(stored)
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
  replacePage: () => undefined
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
  forgetPersistentSession: () => Promise.resolve(),
  storePersistentSession: () =>
    new Promise<void>(resolve => {
      release = resolve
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
  const { SessionProvider } = await import('./session')
  act(() => {
    render(<SessionProvider config={config}>{null}</SessionProvider>)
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
