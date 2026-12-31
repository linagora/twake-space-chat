/** @jest-environment jsdom */
import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'

import { type AppConfig } from './config'
import { type useSession } from './session'

const HS = 'https://hs.test'
const A: MatrixCredentials = {
  homeserverUrl: HS,
  userId: '@a:hs.test',
  deviceId: 'Da',
  accessToken: 'ta'
}
const B: MatrixCredentials = { ...A, userId: '@b:hs.test', deviceId: 'Db' }

let events: string[] = []
let runningNow: MatrixCredentials[] = []
let answerRunning = (): void => undefined
let refused = new Set<string>()

beforeEach(() => {
  events = []
  runningNow = []
  refused = new Set()
  hasSharedWorker = true
  Object.assign(Object.getPrototypeOf(performance) as object, {
    mark: () => ({}),
    getEntriesByName: () => []
  })
})

let hasAnswered = false
let hasSharedWorker = true
const mockWorker = {
  control: {
    prepare: ({ userId }: MatrixCredentials) => {
      events.push(`prepare ${userId}`)
      return Promise.resolve()
    },
    running: () =>
      hasAnswered
        ? Promise.resolve(runningNow)
        : new Promise(resolve => {
            answerRunning = () => {
              hasAnswered = true
              resolve(runningNow)
            }
          }),
    probe: () => Promise.resolve(true),
    start: (each: MatrixCredentials) => {
      events.push(`start ${each.userId}`)
      return Promise.resolve(each)
    },
    subscribeEvents: () => () => undefined
  },
  servicesOf: () => ({})
}
jest.mock('./sharedSession', () => ({
  connectSharedSession: () => (hasSharedWorker ? mockWorker : null)
}))
jest.mock('@/adapters/matrix/earlyAnswers', () => ({
  askEarly: ({ userId }: MatrixCredentials) => {
    events.push(`page asks early ${userId}`)
  }
}))
jest.mock('./storeLock', () => ({ holdStoreLock: () => Promise.resolve(null) }))
jest.mock('./reloadPage', () => ({ reloadPage: () => undefined }))
jest.mock('./navigatePage', () => ({
  assignPage: () => undefined,
  replacePage: () => {
    events.push('sso')
  }
}))
jest.mock('./wireChatApp', () => ({
  wireChatApp: () => ({ app: { calls: {} }, stop: () => Promise.resolve() })
}))
jest.mock('./twakeSso', () => ({
  completeTwakeSso: () => Promise.resolve(),
  signInTwakeSso: () => () => Promise.resolve(false),
  twakeSsoOf: () => null,
  platformOf: () => null,
  twakeSsoAsked: () => Promise.resolve()
}))
jest.mock('@/adapters/tom/discoverTwakeServices', () => ({
  discoverTwakeServices: (_homeserver: string, userId: string) => {
    events.push(`services ${userId}`)
    return Promise.resolve({ liveKitUrl: null })
  }
}))
jest.mock('@/adapters/matrix/persistentSession', () => ({
  STORE_KEY_UNREADABLE: 'unreadable',
  indexedDbSessionVault: () => ({}),
  readPersistentSessions: () =>
    Promise.resolve({ accounts: [A, B], active: A.userId }),
  forgetPersistentSession: (_vault: unknown, userId: string) => {
    events.push(`forget ${userId}`)
    return Promise.resolve()
  },
  storePersistentSession: () => Promise.resolve(),
  saveActiveSession: () => Promise.resolve()
}))
jest.mock('@/adapters/matrix/sessionStore', () => ({
  isSessionValid: ({ userId }: MatrixCredentials) => {
    events.push(`whoami ${userId}`)
    return Promise.resolve(!refused.has(userId))
  },
  readRetryAfterSeconds: () => null
}))

type State = ReturnType<typeof useSession>['state']

async function boot(): Promise<{
  state: () => State
  workerAnswers: () => Promise<void>
}> {
  hasAnswered = false
  jest.resetModules()
  process.env.RTL_SKIP_AUTO_CLEANUP = 'true'
  const { render, act } = await import('@testing-library/react')
  const { SessionProvider, useSession: useFreshSession } =
    await import('./session')
  let latest: State = { status: 'loading', homeserverUrl: HS }
  function Watch(): null {
    latest = useFreshSession().state
    return null
  }
  const settle = (): Promise<void> =>
    act(() => new Promise<void>(resolve => setTimeout(resolve, 30)))
  render(
    <SessionProvider config={{ homeserverUrl: HS } as AppConfig}>
      <Watch />
    </SessionProvider>
  )
  await settle()
  return {
    state: () => latest,
    workerAnswers: () => {
      answerRunning()
      return settle()
    }
  }
}

describe('the start of a signed-in page', () => {
  it('asks the server beside a worker still loading, and starts nothing before both answered', async () => {
    const page = await boot()

    expect(new Set(events)).toEqual(
      new Set(
        [A, B].flatMap(({ userId }) => [
          `whoami ${userId}`,
          `services ${userId}`,
          `prepare ${userId}`
        ])
      )
    )

    await page.workerAnswers()

    expect(events.slice(6)).toEqual([`start ${A.userId}`, `start ${B.userId}`])
    expect(page.state().status).toBe('ready')
  })

  it('forgets an account the server refuses, and never starts it', async () => {
    refused = new Set([B.userId])
    const page = await boot()
    await page.workerAnswers()

    expect(events).toContain(`forget ${B.userId}`)
    expect(events).not.toContain(`start ${B.userId}`)
    expect(page.state()).toMatchObject({
      status: 'ready',
      accounts: [{ userId: A.userId }]
    })
  })

  it('leaves the end of an account the worker runs to the worker', async () => {
    refused = new Set([B.userId])
    runningNow = [B]
    const page = await boot()
    await page.workerAnswers()

    expect(events).not.toContain(`forget ${B.userId}`)
    expect(page.state()).toMatchObject({
      accounts: [{ userId: A.userId }, { userId: B.userId }]
    })
  })

  it('asks early from the page itself in a browser without shared worker', async () => {
    hasSharedWorker = false
    await boot()

    expect(events).toContain(`page asks early ${A.userId}`)
    expect(events).toContain(`page asks early ${B.userId}`)
  })
})
