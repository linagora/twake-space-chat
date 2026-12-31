import { askEarly } from '@/adapters/matrix/earlyAnswers'
import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'
import { type StoreKeyDevice } from '@/adapters/matrix/persistentSession'
import { KEYS_STORE_TAKEN } from '@/adapters/matrix/storeKey'
import { type Calls } from '@/application/ports/Calls'
import { type DiagnosticContext } from '@/application/ports/Diagnostics'

import { watchKeysStore } from './keysStoreWatch'
import {
  openDeviceSearchIndex,
  startMatrixServices,
  type MatrixServices,
  type SessionEnd
} from './matrixSession'
import { probeServer } from './probeServer'
import { ACCOUNT_NOT_RUNNING, connectRpc } from './rpc'
import { holdStoreLock } from './storeLock'
import { trackJoins } from './trackJoins'
import { createWorkerDiagnostics, wireSdkSinks } from './workerDiagnostics'

export type SharedSessionEvent =
  SessionEnd | 'taken-over' | 'started' | 'store-closed' | 'sync-stopped'

export interface SharedSessionControl {
  attach(tabLock: string): Promise<void>
  running(): Promise<MatrixCredentials[]>
  prepare(credentials: MatrixCredentials): Promise<void>
  start(
    credentials: MatrixCredentials,
    options: StartOptions
  ): Promise<MatrixCredentials>
  subscribeEvents(
    listener: (userId: string, event: SharedSessionEvent) => void
  ): () => void
  markActive(): Promise<void>
  probe(homeserverUrl: string): Promise<boolean>
  stopAll(): Promise<void>
}

export interface StartOptions {
  liveKitUrl: string | null
  suggestionsUserId?: string | null
  sideServiceUserId?: string | null
  openRoomId?: string | null
  waitMs?: number
}

export interface SharedSessionTab {
  openSsoFallback(url: string): Promise<void>
  report(error: Error, context: DiagnosticContext): Promise<void>
  readStoreKey(device: StoreKeyDevice): Promise<Uint8Array | null>
  createStoreKey(device: StoreKeyDevice): Promise<Uint8Array | null>
}

interface Running {
  credentials: MatrixCredentials
  services: MatrixServices
  isBroken: boolean
  retire(): void
}

const running = new Map<string, Running>()
const starting = new Map<string, Promise<Running>>()
const eventListeners = new Set<
  (userId: string, event: SharedSessionEvent) => void
>()
let lastTab: SharedSessionTab | null = null

const diagnostics = createWorkerDiagnostics()
wireSdkSinks(diagnostics)
self.addEventListener('error', event => {
  diagnostics.report(event.error ?? new Error('error event'), {
    area: 'worker',
    operation: 'error'
  })
})
self.addEventListener('unhandledrejection', event => {
  diagnostics.report(event.reason, {
    area: 'worker',
    operation: 'unhandledrejection'
  })
})

const SYNC_STOP_CLASS = {
  'loop-ended': 'SyncLoopEnded',
  'no-response': 'SyncNoResponse'
} as const

function broadcast(userId: string, event: SharedSessionEvent): void {
  for (const listener of eventListeners) listener(userId, event)
}

let isWatchingStore = false
function watchStore(): void {
  if (isWatchingStore) return
  isWatchingStore = true
  watchKeysStore({
    indexedDB: self.indexedDB,
    storage: navigator.storage,
    diagnostics,
    onClosed: () => {
      isWatchingStore = false
      for (const each of running.values()) {
        each.isBroken = true
        broadcast(each.credentials.userId, 'store-closed')
      }
    }
  })
}

async function startRunning(
  credentials: MatrixCredentials,
  options: StartOptions,
  tab: SharedSessionTab
): Promise<Running> {
  const { userId } = credentials
  watchStore()
  let services: MatrixServices | null = null
  let isLost = false as boolean
  let isRetired = false
  const onLost = (): void => {
    if (isRetired) return
    isLost = true
    services?.session.stop()
    running.delete(userId)
    broadcast(userId, 'taken-over')
  }
  const lock =
    (await holdStoreLock(
      credentials,
      options.waitMs !== undefined
        ? { signal: AbortSignal.timeout(options.waitMs) }
        : { ifAvailable: true },
      onLost
    )) ?? (await holdStoreLock(credentials, { steal: true }, onLost))
  if (!lock) throw new Error('keys_store_unavailable')
  try {
    services = await startMatrixServices(credentials, {
      openSearchIndex: key => openDeviceSearchIndex(credentials, key),
      openSsoFallback: url =>
        lastTab
          ? lastTab.openSsoFallback(url)
          : Promise.reject(new Error('reauthentication_cancelled')),
      ...options,
      diagnostics,
      storeKey: {
        read: () => tab.readStoreKey(credentials),
        create: () => tab.createStoreKey(credentials)
      }
    })
  } catch (error) {
    lock.release()
    throw error
  }
  if (isLost) {
    services.session.stop()
    throw new Error(KEYS_STORE_TAKEN)
  }
  const { session } = services
  const forgetEnd = session.subscribeEnd(end => {
    running.delete(userId)
    lock.release()
    broadcast(userId, end)
  })
  const forgetSyncStopped = session.subscribeSyncStopped(cause => {
    forgetSyncStopped()
    started.isBroken = true
    diagnostics.report(new Error('sync stopped'), {
      area: 'worker',
      operation: 'sync-stopped',
      cause: { errorClass: SYNC_STOP_CLASS[cause] }
    })
    broadcast(userId, 'sync-stopped')
  })
  const started: Running = {
    credentials,
    services,
    isBroken: false,
    retire: () => {
      isRetired = true
      forgetEnd()
      forgetSyncStopped()
      try {
        session.stop()
      } finally {
        lock.release()
      }
    }
  }
  running.set(userId, started)
  broadcast(userId, 'started')
  return started
}

function stopAllSessions(): Promise<void> {
  for (const each of running.values()) each.services.session.stop()
  running.clear()
  starting.clear()
  return Promise.resolve()
}

function serveTab(port: MessagePort): void {
  port.start()
  const joined = new Map<string, Set<string>>()
  const tracked = new Map<string, { services: MatrixServices; calls: Calls }>()
  let tab: SharedSessionTab | null = null
  let detachDiagnostics = (): void => undefined
  const control: SharedSessionControl = {
    attach: tabLock => {
      void navigator.locks.request(tabLock, async () => {
        rpc.dispose()
        detachDiagnostics()
        if (lastTab === tab) lastTab = null
        for (const [userId, rooms] of joined) {
          for (const roomId of rooms) {
            await running
              .get(userId)
              ?.services.calls.saveLeave(roomId)
              .catch((error: unknown) => {
                diagnostics.report(error, {
                  area: 'worker',
                  operation: 'leave-call'
                })
              })
          }
        }
        port.close()
      })
      return Promise.resolve()
    },
    running: async () => {
      await Promise.allSettled(starting.values())
      return [...running.values()].map(each => each.credentials)
    },
    prepare: credentials => {
      const { userId } = credentials
      if (!running.has(userId) && !starting.has(userId)) askEarly(credentials)
      return Promise.resolve()
    },
    start: async (credentials, options) => {
      const { userId } = credentials
      const current = running.get(userId)
      if (current) {
        if (current.credentials.homeserverUrl !== credentials.homeserverUrl) {
          throw new Error('account_mismatch')
        }
        if (!current.isBroken) return current.credentials
        running.delete(userId)
        current.retire()
      }
      let start = starting.get(userId)
      if (!start) {
        start = startRunning(credentials, options, remoteTab).finally(() => {
          starting.delete(userId)
        })
        starting.set(userId, start)
      }
      return (await start).credentials
    },
    subscribeEvents: listener => {
      eventListeners.add(listener)
      return () => eventListeners.delete(listener)
    },
    markActive: () => {
      lastTab = tab
      return Promise.resolve()
    },
    probe: probeServer,
    stopAll: stopAllSessions
  }
  const serve = (target: string): object | undefined => {
    if (target === 'control') return control
    const space = target.indexOf(' ')
    const service = target.slice(0, space)
    const userId = target.slice(space + 1)
    if (space < 0) return undefined
    const services = running.get(userId)?.services
    if (!services) throw new Error(ACCOUNT_NOT_RUNNING)
    if (service !== 'calls') return services[service as keyof MatrixServices]
    let rooms = joined.get(userId)
    if (!rooms) {
      rooms = new Set()
      joined.set(userId, rooms)
    }
    let calls = tracked.get(userId)
    if (calls?.services !== services) {
      calls = { services, calls: trackJoins(services.calls, rooms) }
      tracked.set(userId, calls)
    }
    return calls.calls
  }
  const rpc = connectRpc<{ tab: SharedSessionTab }>(
    port,
    serve,
    (error, target, method) => {
      diagnostics.reportServed(error, target, method)
    }
  )
  const remoteTab = rpc.remote('tab')
  tab = remoteTab
  const detach = diagnostics.attach({
    report: (error, context) => {
      // eslint-disable-next-line no-restricted-syntax, promise/no-promise-in-callback
      remoteTab.report(error as Error, context).catch(() => undefined)
    }
  })
  detachDiagnostics = () => {
    detach()
  }
}

self.addEventListener('connect', event => {
  const port = (event as MessageEvent).ports[0]
  if (port) serveTab(port)
})
