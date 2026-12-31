import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'
import { type StoreKeySource } from '@/adapters/matrix/storeKey'
import { type DiagnosticContext } from '@/application/ports/Diagnostics'

import {
  type SharedSessionControl,
  type SharedSessionEvent
} from './matrixWorker'

const HS = 'https://hs.test'
const credentials = (name: string): MatrixCredentials => ({
  homeserverUrl: HS,
  userId: `@${name}:hs.test`,
  deviceId: `D${name}`,
  accessToken: `t${name}`
})
const A = credentials('a')
const B = credentials('b')
const STORE_CLOSED = 'store-closed' as SharedSessionEvent

interface FakeClient {
  userId: string
  stop: jest.Mock
  messageSender: object
  calls: object
  syncStops: (cause: 'loop-ended' | 'no-response') => void
}
let tabReports: [Error, DiagnosticContext][] = []
let startOptions: { storeKey: StoreKeySource }[] = []
let tabKeyCalls: [string, unknown][] = []
let clients: FakeClient[] = []
let lockHolders = new Map<string, () => void>()
let lateRelease: 'told-while-starting' | 'told-once-running' | null = null
let losses: (() => void)[] = []
let lossesTold = 0
function tellLoss(holder: () => void): void {
  lossesTold += 1
  holder()
}
function loseLock(holder: () => void): void {
  if (lateRelease === 'told-once-running') losses.push(holder)
  else if (lateRelease === 'told-while-starting') {
    queueMicrotask(() => {
      tellLoss(holder)
    })
  } else tellLoss(holder)
}
let watches: { onClosed?: () => void }[] = []
const port: { served: ((target: string) => object | undefined) | null } = {
  served: null
}

jest.mock('./matrixSession', () => ({
  openDeviceSearchIndex: () => Promise.resolve({}),
  startMatrixServices: (
    each: MatrixCredentials,
    options: { storeKey: StoreKeySource }
  ) => {
    startOptions.push(options)
    const syncListeners = new Set<(cause: string) => void>()
    const client: FakeClient = {
      userId: each.userId,
      stop: jest.fn(),
      messageSender: {},
      calls: {},
      syncStops: cause => {
        for (const listener of syncListeners) listener(cause)
      }
    }
    clients.push(client)
    return Promise.resolve({
      messageSender: client.messageSender,
      calls: client.calls,
      session: {
        stop: client.stop,
        subscribeEnd: () => () => undefined,
        subscribeSyncStopped: (listener: (cause: string) => void) => {
          syncListeners.add(listener)
          return () => syncListeners.delete(listener)
        }
      }
    })
  }
}))
const askedEarly: string[] = []
jest.mock('@/adapters/matrix/earlyAnswers', () => ({
  askEarly: (account: MatrixCredentials) => {
    askedEarly.push(account.userId)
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
    if (holder) loseLock(holder)
    return Promise.resolve({
      release: () => {
        if (lateRelease) return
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
      remote: () => ({
        readStoreKey: (device: unknown) => {
          tabKeyCalls.push(['read', device])
          return Promise.resolve(null)
        },
        createStoreKey: (device: unknown) => {
          tabKeyCalls.push(['create', device])
          return Promise.resolve(null)
        },
        report: (error: Error, context: DiagnosticContext) => {
          tabReports.push([error, context])
          return Promise.resolve()
        }
      }),
      dispose: () => undefined
    }
  }
}))
jest.mock('@/adapters/matrix/quietLogger', () => ({
  setSdkErrorSink: () => undefined,
  setSdkWarnSink: () => undefined
}))

const forgetPort = (): void => {
  port.served = null
}
const ask = (target: string): object | undefined => port.served?.(target)

interface Worker {
  control: SharedSessionControl
  events: [string, SharedSessionEvent][]
  portOf: (service: string, userId: string) => object | undefined
  storeCloses: () => void
}

async function workerWith(...accounts: MatrixCredentials[]): Promise<Worker> {
  jest.resetModules()
  clients = []
  startOptions = []
  tabKeyCalls = []
  lockHolders = new Map()
  lateRelease = null
  losses = []
  lossesTold = 0
  watches = []
  tabReports = []
  forgetPort()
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
      expect(watches.length).toBeGreaterThan(0)
      watches.at(-1)?.onClosed?.()
    }
  }
}

const START = { liveKitUrl: null }

describe('the shared worker whose keys store the browser closed', () => {
  it('reads and makes the key of the store through the tab that started it', async () => {
    const worker = await workerWith()
    await worker.control.start(A, START)

    await startOptions[0]?.storeKey.read()
    await startOptions[0]?.storeKey.create()

    expect(tabKeyCalls).toEqual([
      ['read', expect.objectContaining({ userId: A.userId })],
      ['create', expect.objectContaining({ userId: A.userId })]
    ])
  })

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

describe('the watch of the keys store in the shared worker', () => {
  it('is one for the worker, whatever the accounts and the tabs', async () => {
    const worker = await workerWith(A, B)
    await worker.control.start(A, START)

    expect(watches).toHaveLength(1)
  })

  it('is started again by the start that follows a closure, once', async () => {
    const worker = await workerWith(A, B)
    worker.storeCloses()

    await worker.control.start(A, START)
    await worker.control.start(B, START)

    expect(watches).toHaveLength(2)
  })
})

describe('the keys store taken by another owner from a running client', () => {
  const takenFrom = (userId: string): void => {
    const holder = lockHolders.get(userId)
    expect(holder).toBeDefined()
    lockHolders.delete(userId)
    holder?.()
  }

  it('stops the client and tells the tabs', async () => {
    const worker = await workerWith(A)

    takenFrom(A.userId)

    expect(worker.events).toContainEqual([A.userId, 'taken-over'])
    expect(clients[0]?.stop).toHaveBeenCalledTimes(1)
    expect(await worker.control.running()).toEqual([])
  })

  it('does so for the fresh client that replaced a dead one', async () => {
    const worker = await workerWith(A)
    worker.storeCloses()
    await worker.control.start(A, START)
    expect(worker.events).not.toContainEqual([A.userId, 'taken-over'])

    takenFrom(A.userId)

    expect(worker.events).toContainEqual([A.userId, 'taken-over'])
    expect(clients[1]?.stop).toHaveBeenCalledTimes(1)
    expect(await worker.control.running()).toEqual([])
  })
})

describe.each(['told-while-starting', 'told-once-running'] as const)(
  'the dead client whose lock is taken before its release is known (%s)',
  moment => {
    async function comeBack(worker: Worker, tabs = 1): Promise<void> {
      lateRelease = moment
      await Promise.all(
        Array.from({ length: tabs }, () => worker.control.start(A, START))
      )
      for (const holder of losses.splice(0)) tellLoss(holder)
      expect(lossesTold).toBe(1)
    }

    it('tells no tab that the store was taken', async () => {
      const worker = await workerWith(A)
      worker.storeCloses()

      await comeBack(worker)

      expect(worker.events).not.toContainEqual([A.userId, 'taken-over'])
    })

    it('keeps the fresh client running: no third one for the next tab', async () => {
      const worker = await workerWith(A)
      worker.storeCloses()

      await comeBack(worker)

      expect(await worker.control.running()).toEqual([A])
      expect(await worker.control.start(A, START)).toEqual(A)
      expect(clients).toHaveLength(2)
      expect(clients[1]?.stop).not.toHaveBeenCalled()
      expect(worker.portOf('messageSender', A.userId)).toBe(
        clients[1]?.messageSender
      )
    })

    it('makes one fresh client for two tabs coming back at the same time', async () => {
      const worker = await workerWith(A)
      worker.storeCloses()

      await comeBack(worker, 2)

      expect(clients).toHaveLength(2)
      expect(clients[1]?.stop).not.toHaveBeenCalled()
      expect(await worker.control.running()).toEqual([A])
      expect(worker.events).not.toContainEqual([A.userId, 'taken-over'])
    })
  }
)

const SYNC_STOPPED = 'sync-stopped' as SharedSessionEvent

describe('the shared worker whose client stopped syncing', () => {
  const syncReports = (): DiagnosticContext[] =>
    tabReports
      .map(([, context]) => context)
      .filter(context => context.operation === 'sync-stopped')

  it('tells the tabs of that account, not those of the other', async () => {
    const worker = await workerWith(A, B)

    clients[0]?.syncStops('loop-ended')

    expect(worker.events).toContainEqual([A.userId, SYNC_STOPPED])
    expect(worker.events).not.toContainEqual([B.userId, SYNC_STOPPED])
  })

  it.each([
    ['its loop ended', 'loop-ended', 'SyncLoopEnded'],
    ['no response came for too long', 'no-response', 'SyncNoResponse']
  ] as const)(
    'reports once that %s, with no id',
    async (_name, cause, errorClass) => {
      await workerWith(A)

      clients[0]?.syncStops(cause)

      expect(syncReports()).toEqual([
        { area: 'worker', operation: 'sync-stopped', cause: { errorClass } }
      ])
      const sent = JSON.stringify(
        tabReports.map(([error, context]) => [error.message, context])
      )
      expect(sent).not.toContain(A.userId)
      expect(sent).not.toContain('hs.test')
    }
  )

  it('tells and reports a stopped sync once, though both signs come', async () => {
    const worker = await workerWith(A)

    clients[0]?.syncStops('loop-ended')
    clients[0]?.syncStops('no-response')

    expect(
      worker.events.filter(([, event]) => event === SYNC_STOPPED)
    ).toHaveLength(1)
    expect(syncReports()).toHaveLength(1)
  })

  it('gives the tab that comes back a fresh client, the stopped one stopped', async () => {
    const worker = await workerWith(A)
    const [stopped] = clients
    stopped?.syncStops('no-response')

    expect(await worker.control.start(A, START)).toEqual(A)

    expect(clients).toHaveLength(2)
    expect(stopped?.stop).toHaveBeenCalledTimes(1)
    expect(worker.portOf('messageSender', A.userId)).toBe(
      clients[1]?.messageSender
    )
    expect(worker.events).not.toContainEqual([A.userId, 'taken-over'])
  })

  it('makes one fresh client when two tabs come back at the same time', async () => {
    const worker = await workerWith(A)
    clients[0]?.syncStops('loop-ended')

    await Promise.all([
      worker.control.start(A, START),
      worker.control.start(A, START)
    ])

    expect(clients).toHaveLength(2)
    expect(clients[1]?.stop).not.toHaveBeenCalled()
  })

  it('keeps the client of the other account running', async () => {
    const worker = await workerWith(A, B)
    clients[0]?.syncStops('loop-ended')

    await worker.control.start(A, START)
    await worker.control.start(B, START)

    expect(clients).toHaveLength(3)
    expect(clients[1]?.stop).not.toHaveBeenCalled()
  })

  it('repairs the fresh client too when its sync stops in turn', async () => {
    const worker = await workerWith(A)
    clients[0]?.syncStops('loop-ended')
    await worker.control.start(A, START)
    const told = worker.events.length

    clients[1]?.syncStops('no-response')
    await worker.control.start(A, START)

    expect(worker.events.slice(told)).toContainEqual([A.userId, SYNC_STOPPED])
    expect(syncReports()).toHaveLength(2)
    expect(clients).toHaveLength(3)
  })

  it('ignores a late sign of the client it already replaced', async () => {
    const worker = await workerWith(A)
    const [old] = clients
    old?.syncStops('loop-ended')
    await worker.control.start(A, START)
    const told = worker.events.length

    old?.syncStops('no-response')
    await worker.control.start(A, START)

    expect(worker.events.slice(told)).not.toContainEqual([
      A.userId,
      SYNC_STOPPED
    ])
    expect(clients).toHaveLength(2)
  })
})

describe('an account the tab says it is about to start', () => {
  it('is asked for early once cold, never while its client runs', async () => {
    askedEarly.length = 0
    const worker = await workerWith(A)

    await worker.control.prepare(A)
    await worker.control.prepare(B)

    expect(askedEarly).toEqual([B.userId])
  })
})
