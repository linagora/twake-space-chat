import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'

import {
  type SharedSessionControl,
  type SharedSessionEvent
} from './matrixWorker'

// chat-ng, 2026-11-21, evening: the browser closed the keys store under the
// shared worker, whose client went on syncing while every send failed.
// Decided on 2026-11-22: the worker tells its tabs, which reload by
// themselves. It stops nothing at that moment: the signalling of a call goes
// through the client, and a tab in a call reloads only once the call is
// over. The tab that comes back must not be handed the dead client again:
// its start replaces it by a fresh one, once, however many tabs come back.
//
// Accepted limit, not pinned: with two tabs of one account, one of them in a
// call, the reload of the other replaces the client and that call may drop.
//
// The worker is driven as a tab drives it: through the `control` it serves
// on the port. The Matrix client, the Web Locks and the watch of the store
// are doubles; the lock double refuses a second holder and tells the first
// one when it is stolen from, as `holdStoreLock` does.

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

interface FakeClient {
  userId: string
  stop: jest.Mock
  messageSender: object
  calls: object
}
// Every client started, in order
let clients: FakeClient[] = []
let lockHolders = new Map<string, () => void>()
// What the worker gave the watch of the keys store
let watches: { onClosed?: () => void }[] = []
// What the worker serves on the port of the tab, by name
const port: { served: ((target: string) => object | undefined) | null } = {
  served: null
}

jest.mock('./matrixSession', () => ({
  openDeviceSearchIndex: () => Promise.resolve({}),
  startMatrixServices: (each: MatrixCredentials) => {
    const client: FakeClient = {
      userId: each.userId,
      stop: jest.fn(),
      messageSender: {},
      calls: {}
    }
    clients.push(client)
    return Promise.resolve({
      messageSender: client.messageSender,
      calls: client.calls,
      session: { stop: client.stop, subscribeEnd: () => () => undefined }
    })
  }
}))
jest.mock('./storeLock', () => ({
  holdStoreLock: (
    account: { userId: string },
    options: { steal?: boolean },
    onLost: () => void
  ) => {
    const holder = lockHolders.get(account.userId)
    if (holder && !options.steal) return Promise.resolve(null)
    lockHolders.set(account.userId, onLost)
    holder?.()
    return Promise.resolve({
      release: () => {
        if (lockHolders.get(account.userId) === onLost) {
          lockHolders.delete(account.userId)
        }
      }
    })
  }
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
jest.mock('./rpc', () => ({
  connectRpc: (_port: unknown, serve: (target: string) => object) => {
    port.served = serve
    return {
      remote: () => ({ report: () => Promise.resolve() }),
      dispose: () => undefined
    }
  }
}))
jest.mock('@/adapters/matrix/quietLogger', () => ({
  setSdkErrorSink: () => undefined
}))

const forgetPort = (): void => {
  port.served = null
}
const ask = (target: string): object | undefined => port.served?.(target)

interface Worker {
  control: SharedSessionControl
  /** The events the tabs were sent, in order. */
  events: [string, SharedSessionEvent][]
  /** The port of the client of an account, as a tab reaches it. */
  portOf: (service: string, userId: string) => object | undefined
  /** The browser closes the keys store under the worker. */
  storeCloses: () => void
}

/** A worker with one tab connected, the accounts started. */
async function workerWith(...accounts: MatrixCredentials[]): Promise<Worker> {
  jest.resetModules()
  clients = []
  lockHolders = new Map()
  watches = []
  forgetPort()
  // The scope of a shared worker: what the module listens on
  const listeners = new Map<string, ((event: unknown) => void)[]>()
  Object.assign(globalThis, {
    self: globalThis,
    addEventListener: (type: string, each: (event: unknown) => void) => {
      listeners.set(type, [...(listeners.get(type) ?? []), each])
    }
  })
  await import('./matrixWorker')
  for (const connect of listeners.get('connect') ?? []) {
    connect({ ports: [{ start: () => undefined, close: () => undefined }] })
  }
  const control = ask('control') as SharedSessionControl
  const events: [string, SharedSessionEvent][] = []
  control.subscribeEvents((userId, event) => {
    events.push([userId, event])
  })
  for (const each of accounts) {
    await control.start(each, { liveKitUrl: null })
  }
  return {
    control,
    events,
    portOf: (service, userId) => ask(`${service} ${userId}`),
    storeCloses: () => {
      // The watch the worker started last: a closure is told once per watch
      expect(watches.length).toBeGreaterThan(0)
      watches.at(-1)?.onClosed?.()
    }
  }
}

const START = { liveKitUrl: null }

describe('the shared worker whose keys store the browser closed', () => {
  it('tells its tabs for each account it runs', async () => {
    const worker = await workerWith(A, B)

    worker.storeCloses()

    expect(worker.events).toContainEqual([A.userId, STORE_CLOSED])
    expect(worker.events).toContainEqual([B.userId, STORE_CLOSED])
  })

  it('stops no client by itself: the tab in a call keeps its signalling', async () => {
    const worker = await workerWith(A, B)
    const callsOfA = worker.portOf('calls', A.userId)

    worker.storeCloses()

    expect(worker.events).toContainEqual([A.userId, STORE_CLOSED])
    expect(clients.map(each => each.stop.mock.calls.length)).toEqual([0, 0])
    expect(await worker.control.running()).toEqual([A, B])
    expect(worker.portOf('calls', A.userId)).toBe(callsOfA)
  })

  it('gives the tab that comes back a fresh client, the dead one stopped', async () => {
    const worker = await workerWith(A)
    const [dead] = clients
    worker.storeCloses()

    const started = await worker.control.start(A, START)

    expect(started).toEqual(A)
    expect(clients).toHaveLength(2)
    expect(dead?.stop).toHaveBeenCalledTimes(1)
    expect(clients[1]?.stop).not.toHaveBeenCalled()
    expect(worker.portOf('messageSender', A.userId)).toBe(
      clients[1]?.messageSender
    )
    expect(await worker.control.running()).toEqual([A])
  })

  // The fresh client takes the lock of the store the dead one held: taken
  // by force, the worker would tell its tabs « taken over » and they would
  // reload a second time
  it('replaces the client without telling the tabs that the store was taken', async () => {
    const worker = await workerWith(A)
    worker.storeCloses()

    await worker.control.start(A, START)

    expect(clients).toHaveLength(2)
    expect(worker.events).not.toContainEqual([A.userId, 'taken-over'])
  })

  it('makes one fresh client when two tabs come back at the same time', async () => {
    const worker = await workerWith(A)
    worker.storeCloses()

    await Promise.all([
      worker.control.start(A, START),
      worker.control.start(A, START)
    ])
    await worker.control.start(A, START)

    expect(clients).toHaveLength(2)
    expect(clients[1]?.stop).not.toHaveBeenCalled()
  })

  it('replaces the client of the account that comes back, not of the other', async () => {
    const worker = await workerWith(A, B)
    const [, clientOfB] = clients
    worker.storeCloses()

    await worker.control.start(A, START)

    expect(clients.map(each => each.userId)).toEqual([
      A.userId,
      B.userId,
      A.userId
    ])
    expect(clientOfB?.stop).not.toHaveBeenCalled()
  })

  it('watches the store of the fresh client: a later closure is told and repaired too', async () => {
    const worker = await workerWith(A)
    worker.storeCloses()
    await worker.control.start(A, START)
    const told = worker.events.length

    worker.storeCloses()
    await worker.control.start(A, START)

    expect(worker.events.slice(told)).toContainEqual([A.userId, STORE_CLOSED])
    expect(clients).toHaveLength(3)
    expect(clients.map(each => each.stop.mock.calls.length)).toEqual([1, 1, 0])
  })

  it('still hands the running client to a second tab while the store is open', async () => {
    const worker = await workerWith(A)

    await worker.control.start(A, START)

    expect(clients).toHaveLength(1)
    expect(clients[0]?.stop).not.toHaveBeenCalled()
  })
})
