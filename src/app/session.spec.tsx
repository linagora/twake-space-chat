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

jest.mock('./sharedSession', () => ({
  connectSharedSession: () => ({
    control: {
      running: () => Promise.resolve(runningNow),
      start: (each: MatrixCredentials) => {
        if (failing.has(each.userId)) return Promise.reject(new Error('down'))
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
jest.mock('./wireChatApp', () => ({
  wireChatApp: () => ({
    app: { calls: {} },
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
