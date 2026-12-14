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
/** How many times the page asked the worker what it runs. */
let workerAsked = 0
/**
 * The worker as the tab reaches it: answering, answering late (ms), or not
 * at all (frozen with the tab by the browser and never back).
 */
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

/**
 * The error reporting, as the page asks it to send what it holds before it
 * goes: one answer for the test, whenever and however often it is asked
 * (`sent` at once, as without Sentry, unless the test says otherwise).
 */
let reporting: { answer: Promise<void> } = { answer: Promise.resolve() }
/** The reporting is still sending: its answer comes when the test says. */
function reportingStillSends(): { sent: () => void; fails: () => void } {
  let sent = (): void => undefined
  let fails = (): void => undefined
  reporting.answer = new Promise<void>((resolve, reject) => {
    sent = resolve
    fails = () => {
      reject(new Error('network'))
    }
  })
  // Nobody may be waiting for it: a refusal is then not an error of the test
  reporting.answer.catch(() => undefined)
  return { sent, fails }
}

jest.mock('./sharedSession', () => ({
  connectSharedSession: () =>
    hasSharedWorker
      ? {
          control: {
            running: () => {
              workerAsked++
              return answer(stored)
            },
            probe: () => answer(true),
            stopAll: () => answer(undefined),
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

/** The same, at this very moment: no time passes. */
function storeClosesNow(accounts: readonly MatrixCredentials[] = stored): void {
  for (const each of accounts) listener?.(each.userId, STORE_CLOSED)
}

/** The browser shows or hides the tab, and tells the page. */
function pageIs(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state
  })
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    get: () => state === 'hidden'
  })
}
function tabShown(): void {
  pageIs('visible')
  document.dispatchEvent(new Event('visibilitychange'))
}
function tabHidden(): void {
  pageIs('hidden')
  document.dispatchEvent(new Event('visibilitychange'))
}

const realFetch = globalThis.fetch

// Each page of a test listens to the tab on `document`: the pages of earlier
// tests must not go on probing, one test is one page.
const pageListeners: [string, EventListener][] = []
const realAddEventListener = document.addEventListener.bind(document)

beforeEach(() => {
  jest.useFakeTimers()
  jest
    .spyOn(document, 'addEventListener')
    .mockImplementation((type: string, each: unknown, opts?: unknown) => {
      pageListeners.push([type, each as EventListener])
      realAddEventListener(
        type,
        each as EventListener,
        opts as AddEventListenerOptions
      )
    })
  // The User Timing jsdom lacks, which the start of the page marks itself with
  Object.assign(performance, { mark: () => ({}), getEntriesByName: () => [] })
  localStorage.clear()
  sessionStorage.clear()
  stored = [A]
  hasSharedWorker = true
  workerAnswers = 'at-once'
  workerAsked = 0
  pageIs('visible')
  call = { roomId: null, frameRoomId: null, listeners: new Set() }
  reporting = { answer: Promise.resolve() }
  globalThis.fetch = jest
    .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
    .mockResolvedValue({ ok: true, status: 200 } as Response)
})
afterEach(() => {
  jest.restoreAllMocks()
  for (const [type, each] of pageListeners.splice(0))
    document.removeEventListener(type, each)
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

// The report of the closure is the only thing that will say what closes the
// store, and it reaches the page just before the page is told to reload:
// Sentry sends on its own time, and a reload at once would cut it. The page
// reloads once the error reporting has sent what it holds, and after 2
// seconds whatever happens.
describe('the report of the closure, which must leave before the page reloads', () => {
  it('waits for the error reporting to have sent what it holds, then reloads once', async () => {
    const { sent } = reportingStillSends()
    const page = await load()

    storeClosesNow()
    await page.later(SECOND)
    expect(reload).not.toHaveBeenCalled()

    sent()
    await page.later(0)
    expect(reload).toHaveBeenCalledTimes(1)
    // The 2 seconds pass after it: no second reload
    await page.later(5 * SECOND)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reloads after 2 seconds when the error reporting never answers', async () => {
    const { sent } = reportingStillSends()
    const page = await load()

    storeClosesNow()
    await page.later(2 * SECOND - 1)
    expect(reload).not.toHaveBeenCalled()

    await page.later(1)
    expect(reload).toHaveBeenCalledTimes(1)
    // Its answer comes at last: no second reload
    sent()
    await page.later(5 * SECOND)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reloads once when both accounts tell the closure while it waits', async () => {
    stored = [A, B]
    const { sent } = reportingStillSends()
    const page = await load()

    storeClosesNow([A, B])
    await page.later(SECOND)
    expect(reload).not.toHaveBeenCalled()

    sent()
    await page.later(5 * SECOND)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reloads all the same when the error reporting fails to send', async () => {
    const { fails } = reportingStillSends()
    const page = await load()

    storeClosesNow()
    fails()
    await page.later(0)

    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reloads at once when there is nothing to send, as without Sentry', async () => {
    const page = await load()

    storeClosesNow()
    await page.later(0)

    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('still remembers the reload it waited for: a closure right after leaves the app open', async () => {
    reportingStillSends()
    const page = await load()
    storeClosesNow()
    await page.later(2 * SECOND)
    expect(reload).toHaveBeenCalledTimes(1)
    const reloaded = await load()

    await reloaded.later(10 * SECOND)
    await storeCloses(reloaded)

    expect(reload).toHaveBeenCalledTimes(1)
    expect(reloaded.status()).toBe('ready')
  })

  it('waits for it at the end of a call too', async () => {
    call.roomId = '!call:hs.test'
    const { sent } = reportingStillSends()
    const page = await load()
    await storeCloses(page)

    call.roomId = null
    callChanged()
    await page.later(SECOND)
    expect(reload).not.toHaveBeenCalled()

    sent()
    await page.later(0)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reloads 2 seconds after the end of the call at the latest', async () => {
    call.roomId = '!call:hs.test'
    reportingStillSends()
    const page = await load()
    await storeCloses(page)
    await page.later(HOUR)
    expect(reload).not.toHaveBeenCalled()

    call.roomId = null
    callChanged()
    await page.later(2 * SECOND)

    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('waits for it where the page runs the client itself', async () => {
    hasSharedWorker = false
    const { sent } = reportingStillSends()
    const page = await load()

    watches[0]?.onClosed?.()
    await page.later(SECOND)
    expect(reload).not.toHaveBeenCalled()

    sent()
    await page.later(0)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reloads 2 seconds after the closure at the latest where the page runs the client', async () => {
    hasSharedWorker = false
    reportingStillSends()
    const page = await load()

    watches[0]?.onClosed?.()
    await page.later(2 * SECOND - 1)
    expect(reload).not.toHaveBeenCalled()

    await page.later(1)
    expect(reload).toHaveBeenCalledTimes(1)
  })
})

// Another owner took the keys store: nothing of this tab is worth waiting
// for, and the wait above is not the business of that reload
describe('the keys store taken by another owner', () => {
  it('reloads without waiting for the error reporting', async () => {
    reportingStillSends()
    const page = await load()

    listener?.(A.userId, 'taken-over')
    await page.later(0)

    expect(reload).toHaveBeenCalledTimes(1)
  })
})

// Dia, v0.17.2, 2026-11-25: back to the tab after a while, the new messages
// were missing, a message sent showed and vanished; a reload showed it all.
// The sync of the client had stopped for good, silently. The worker tells
// the page (`sync-stopped`), which reloads as for a closed keys store: once
// the report has left, after the call of the tab, at most once in 10
// minutes, the one window of both.
const SYNC_STOPPED = 'sync-stopped' as SharedSessionEvent

describe('the page told that the sync of its client stopped', () => {
  it('reloads by itself', async () => {
    const page = await load()

    listener?.(A.userId, SYNC_STOPPED)
    await page.later(SECOND)

    expect(reload).toHaveBeenCalledTimes(1)
    expect(page.status()).toBe('ready')
  })

  it('waits for the report to leave first', async () => {
    const { sent } = reportingStillSends()
    const page = await load()

    listener?.(A.userId, SYNC_STOPPED)
    await page.later(SECOND)
    expect(reload).not.toHaveBeenCalled()

    sent()
    await page.later(0)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('waits for the end of the call of the tab', async () => {
    call.roomId = '!call:hs.test'
    const page = await load()

    listener?.(A.userId, SYNC_STOPPED)
    await page.later(SECOND)
    expect(reload).not.toHaveBeenCalled()

    call.roomId = null
    callChanged()
    await page.later(SECOND)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload again right after a reload: the app stays open', async () => {
    const first = await load()
    listener?.(A.userId, SYNC_STOPPED)
    await first.later(SECOND)
    expect(reload).toHaveBeenCalledTimes(1)
    const reloaded = await load()

    await reloaded.later(10 * SECOND)
    listener?.(A.userId, SYNC_STOPPED)
    await reloaded.later(SECOND)
    // Nor for a closed store: one window for both
    await storeCloses(reloaded)

    expect(reload).toHaveBeenCalledTimes(1)
    expect(reloaded.status()).toBe('ready')
  })
})

// The same report: the page stayed open while the browser froze the tab, and
// the shared worker may not come back with it. Each time the tab shows
// again, the page asks the worker what it runs, briefly; no answer is the
// recovery of a dead worker at boot (deadWorker.ts): a new worker and one
// reload, never a loop.
describe('the tab shown again while its worker no longer answers', () => {
  it('reloads once onto a new worker', async () => {
    const page = await load()
    tabHidden()
    await page.later(HOUR)

    workerAnswers = 'never'
    tabShown()
    await page.later(60 * SECOND)

    expect(reload).toHaveBeenCalledTimes(1)
    // The reload meets a new worker, not the frozen one again
    const { readWorkerGeneration } = await import('./workerGeneration')
    expect(readWorkerGeneration(localStorage)).toBe(1)
  })

  it('leaves the page as it is when the worker answers, even after a few seconds', async () => {
    const page = await load()
    tabHidden()
    await page.later(HOUR)

    workerAnswers = 2 * SECOND
    tabShown()
    await page.later(60 * SECOND)

    expect(reload).not.toHaveBeenCalled()
    expect(page.status()).toBe('ready')
  })

  it('reloads once however often the tab shows again meanwhile', async () => {
    const page = await load()
    workerAnswers = 'never'

    tabHidden()
    tabShown()
    await page.later(SECOND)
    tabHidden()
    tabShown()
    await page.later(60 * SECOND)
    tabHidden()
    tabShown()
    await page.later(60 * SECOND)

    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('asks nothing when the tab is hidden', async () => {
    const page = await load()
    workerAnswers = 'never'

    tabHidden()
    await page.later(60 * SECOND)

    expect(reload).not.toHaveBeenCalled()
  })
})

// Sentry 383, 2026-12: WebKit relaunches a killed shared worker and
// reconnects the old page to it. The new worker answers `running()` but runs
// no session, so every call of the page fails (`rpc: no chatRepository`).
// When the tab shows again and the worker answers without an account the
// page still runs, the page reloads as for a closed keys store: after its
// call, at most once in 10 minutes.
describe('the tab shown again while its worker runs none of the accounts of the page', () => {
  it('reloads by itself', async () => {
    const page = await load()
    tabHidden()
    await page.later(HOUR)

    stored = []
    tabShown()
    await page.later(SECOND)

    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reloads when the worker runs one of its two accounts but not the other', async () => {
    stored = [A, B]
    const page = await load()
    tabHidden()
    await page.later(HOUR)

    stored = [A]
    tabShown()
    await page.later(SECOND)

    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('waits for the end of the call of the tab', async () => {
    call.roomId = '!call:hs.test'
    const page = await load()
    tabHidden()
    await page.later(HOUR)

    stored = []
    tabShown()
    await page.later(SECOND)
    expect(reload).not.toHaveBeenCalled()

    call.roomId = null
    callChanged()
    await page.later(SECOND)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload again right after a reload: the app stays open', async () => {
    const first = await load()
    stored = []
    tabShown()
    await first.later(SECOND)
    expect(reload).toHaveBeenCalledTimes(1)
    stored = [A]
    const reloaded = await load()

    await reloaded.later(10 * SECOND)
    stored = []
    tabHidden()
    tabShown()
    await reloaded.later(SECOND)

    expect(reload).toHaveBeenCalledTimes(1)
    expect(reloaded.status()).toBe('ready')
  })

  it('leaves the page as it is when the worker runs all its accounts', async () => {
    stored = [A, B]
    const page = await load()
    tabHidden()
    await page.later(HOUR)

    tabShown()
    await page.later(SECOND)

    expect(reload).not.toHaveBeenCalled()
  })

  it('asks again at the next show after a reload it had to refuse', async () => {
    const first = await load()
    stored = []
    tabShown()
    await first.later(SECOND)
    expect(reload).toHaveBeenCalledTimes(1)
    // A reload ends the old page: it no longer listens to the tab
    for (const [type, each] of pageListeners.splice(0))
      document.removeEventListener(type, each)
    stored = [A]
    const reloaded = await load()
    await reloaded.later(10 * SECOND)
    stored = []
    tabHidden()
    tabShown()
    await reloaded.later(SECOND)
    expect(reload).toHaveBeenCalledTimes(1)
    const askedBefore = workerAsked

    tabHidden()
    tabShown()
    await reloaded.later(SECOND)

    expect(workerAsked).toBe(askedBefore + 1)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('asks the worker once when the tab shows twice before it answers', async () => {
    const page = await load()
    tabHidden()
    await page.later(HOUR)
    workerAnswers = 2 * SECOND
    const askedBefore = workerAsked

    tabShown()
    tabShown()
    await page.later(10 * SECOND)

    expect(workerAsked).toBe(askedBefore + 1)
  })

  it('leaves the page as it is when the missing account was signed out', async () => {
    stored = [A, B]
    const page = await load()
    // Signed out in another tab: the worker stops running it, the page drops it
    stored = [A]
    listener?.(B.userId, 'signed-out')
    await page.later(SECOND)
    tabHidden()
    await page.later(HOUR)

    tabShown()
    await page.later(SECOND)

    expect(reload).not.toHaveBeenCalled()
    expect(page.status()).toBe('ready')
  })
})
