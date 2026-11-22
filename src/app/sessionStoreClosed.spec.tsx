/** @jest-environment jsdom */
import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'

import { type AppConfig } from './config'
import { type SharedSessionEvent } from './matrixWorker'

// chat-ng, 2026-11-21, evening: the browser closed the keys store under the
// running client; every send failed until the user reloaded the page by
// hand. Decided on 2026-11-22: the page reloads by itself as soon as the
// closure is known, after the call of the tab when one is going on, and
// never twice in a short time (no reload loop: a second closure right after
// leaves the page as it is, its failed sends say what they said before).
//
// The reload is watched through its one seam, `reloadPage` of `./reloadPage`.

const HS = 'https://hs.test'
const credentials = (name: string): MatrixCredentials => ({
  homeserverUrl: HS,
  userId: `@${name}:hs.test`,
  deviceId: `D${name}`,
  accessToken: `t${name}`
})
const A = credentials('a')
const B = credentials('b')
// The event is not in the type of the worker yet
const STORE_CLOSED = 'store-closed' as SharedSessionEvent

type Listener = (userId: string, event: SharedSessionEvent) => void
let listener: Listener | null = null
let stored: MatrixCredentials[] = []
// A browser without a shared worker: the page runs the client itself
let hasSharedWorker = true
const reload = jest.fn()

/** The call of the tab, as the screens read it. */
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
/** Something changed in the call: who is in it, or the user left it. */
const callChanged = (): void => {
  for (const each of [...call.listeners]) each()
}

// What the page gave the watch of the keys store, where it runs the client
let watches: { onClosed?: () => void }[] = []

jest.mock('./sharedSession', () => ({
  connectSharedSession: () =>
    hasSharedWorker
      ? {
          control: {
            running: () => Promise.resolve(stored),
            probe: () => Promise.resolve(true),
            stopAll: () => Promise.resolve(),
            start: (each: MatrixCredentials) => Promise.resolve(each),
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
  storePersistentSession: () => Promise.resolve(),
  saveActiveSession: () => Promise.resolve()
}))
jest.mock('@/adapters/matrix/sessionStore', () => ({
  isSessionValid: () => Promise.resolve(true),
  readRetryAfterSeconds: () => null,
  signOutCredentials: () => Promise.resolve()
}))

const config = { homeserverUrl: HS } as AppConfig
const SECOND = 1000
const HOUR = 3600 * SECOND

interface Page {
  status: () => string
  /** Time passes, and what the page had started gets done. */
  later: (ms: number) => Promise<void>
}

/** The page loads, as after a reload: a fresh module, the same tab session. */
async function load(): Promise<Page> {
  jest.resetModules()
  listener = null
  watches = []
  // Its auto cleanup registers hooks, which a running test cannot
  process.env.RTL_SKIP_AUTO_CLEANUP = 'true'
  const { render, act } = await import('@testing-library/react')
  const { SessionProvider, useSession: useFreshSession } =
    await import('./session')
  let status = 'loading'
  function Watch(): null {
    status = useFreshSession().state.status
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
  // Short: what follows a reload is timed from it
  await later(SECOND)
  expect(status).toBe('ready')
  return { status: () => status, later }
}

/** The worker tells the page that the store of these accounts closed. */
async function storeCloses(
  page: Page,
  accounts: readonly MatrixCredentials[] = stored
): Promise<void> {
  for (const each of accounts) listener?.(each.userId, STORE_CLOSED)
  await page.later(SECOND)
}

const realFetch = globalThis.fetch

beforeEach(() => {
  jest.useFakeTimers()
  localStorage.clear()
  sessionStorage.clear()
  stored = [A]
  hasSharedWorker = true
  call = { roomId: null, frameRoomId: null, listeners: new Set() }
  globalThis.fetch = jest
    .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
    .mockResolvedValue({ ok: true, status: 200 } as Response)
})
afterEach(() => {
  jest.useRealTimers()
  globalThis.fetch = realFetch
})

describe('the page told that the browser closed the keys store', () => {
  it('reloads by itself', async () => {
    const page = await load()

    await storeCloses(page)

    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reloads once when the worker tells it for each of its two accounts', async () => {
    stored = [A, B]
    const page = await load()

    await storeCloses(page, [A, B])

    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload again for a closure right after: the app stays open', async () => {
    await storeCloses(await load())
    expect(reload).toHaveBeenCalledTimes(1)
    const reloaded = await load()

    await reloaded.later(10 * SECOND)
    await storeCloses(reloaded)

    expect(reload).toHaveBeenCalledTimes(1)
    expect(reloaded.status()).toBe('ready')
  })

  it('reloads again for a closure hours later', async () => {
    await storeCloses(await load())
    expect(reload).toHaveBeenCalledTimes(1)
    const reloaded = await load()

    await reloaded.later(6 * HOUR)
    await storeCloses(reloaded)

    expect(reload).toHaveBeenCalledTimes(2)
  })

  // A tab that cannot remember its reload would reload in a loop
  it('does not reload when the tab refuses to remember it: the app stays open', async () => {
    const page = await load()
    const refuse = jest
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('QuotaExceededError')
      })
    try {
      await storeCloses(page)
    } finally {
      refuse.mockRestore()
    }

    expect(reload).not.toHaveBeenCalled()
    expect(page.status()).toBe('ready')
  })
})

describe('the keys store closed during a call of the tab', () => {
  it.each<[string, Partial<FakeCall>]>([
    ['a call drawn by Chat', { roomId: '!call:hs.test' }],
    ['a call in the frame of Meet', { frameRoomId: '!call:hs.test' }]
  ])('waits for the end of %s, then reloads', async (_name, inCall) => {
    Object.assign(call, inCall)
    const page = await load()

    await storeCloses(page)
    // Someone else joins: the call goes on
    callChanged()
    await page.later(SECOND)
    expect(reload).not.toHaveBeenCalled()

    call.roomId = null
    call.frameRoomId = null
    callChanged()
    await page.later(SECOND)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('counts that reload too: a closure right after it leaves the app open', async () => {
    call.roomId = '!call:hs.test'
    const page = await load()
    await storeCloses(page)
    // A long call: the reload comes at its end, not at the closure
    await page.later(2 * HOUR)
    call.roomId = null
    callChanged()
    await page.later(SECOND)
    expect(reload).toHaveBeenCalledTimes(1)
    const reloaded = await load()

    await reloaded.later(10 * SECOND)
    await storeCloses(reloaded)

    expect(reload).toHaveBeenCalledTimes(1)
    expect(reloaded.status()).toBe('ready')
  })
})

describe('the keys store closed where the page runs the client itself', () => {
  beforeEach(() => {
    hasSharedWorker = false
  })

  it('watches the store and reloads when the browser closes it', async () => {
    const page = await load()
    expect(watches).toHaveLength(1)

    watches[0]?.onClosed?.()
    await page.later(SECOND)

    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('waits for the end of the call there too', async () => {
    call.roomId = '!call:hs.test'
    const page = await load()

    watches[0]?.onClosed?.()
    await page.later(SECOND)
    expect(reload).not.toHaveBeenCalled()

    call.roomId = null
    callChanged()
    await page.later(SECOND)
    expect(reload).toHaveBeenCalledTimes(1)
  })
})

describe('the keys store of a page served by the shared worker', () => {
  it('is watched by the worker, not by the page', async () => {
    await load()

    expect(watches).toEqual([])
  })
})
