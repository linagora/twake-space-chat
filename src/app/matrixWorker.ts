// The shared worker of the tabs (DECISION.md D19): the Matrix clients of the
// browser, one per account (docs/multi-account-plan.md), their keys stores and
// search indexes. Every tab of the app is a view on them, through `rpc.ts`;
// the first tab that signs an account in starts its client, the next ones
// find it running.
import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'
import { type StoreKeyDevice } from '@/adapters/matrix/persistentSession'
import { KEYS_STORE_TAKEN } from '@/adapters/matrix/storeKey'
import { type Calls } from '@/application/ports/Calls'
import { type DiagnosticContext } from '@/application/ports/Diagnostics'
import { expected } from '@/domain/expected'

import { watchKeysStore } from './keysStoreWatch'
import {
  openDeviceSearchIndex,
  startMatrixServices,
  type MatrixServices,
  type SessionEnd
} from './matrixSession'
import { ACCOUNT_NOT_RUNNING, connectRpc } from './rpc'
import { holdStoreLock } from './storeLock'
import { trackJoins } from './trackJoins'
import { createWorkerDiagnostics, wireSdkSinks } from './workerDiagnostics'

/**
 * Sent to the tabs: the session ended, another owner took the keys, an
 * account started (the tabs that run the page add it), the browser closed
 * the keys store under the client (the tabs reload, D781), or the sync of
 * the client stopped for good (the tabs reload the same way).
 */
export type SharedSessionEvent =
  SessionEnd | 'taken-over' | 'started' | 'store-closed' | 'sync-stopped'

/** What the worker serves to a tab under `control`. */
export interface SharedSessionControl {
  /**
   * Names the Web Lock the tab holds as long as it lives: the worker learns
   * so that it closed, and drops what it had subscribed or joined.
   */
  attach(tabLock: string): Promise<void>
  /** The sessions running here, one per account. */
  running(): Promise<MatrixCredentials[]>
  /**
   * Starts the session of an account, or answers the one of that account
   * already running. The keys store
   * held by another owner (the worker of another build of the app) is taken
   * from it: its tabs reload into this build (D124).
   */
  start(
    credentials: MatrixCredentials,
    options: StartOptions
  ): Promise<MatrixCredentials>
  subscribeEvents(
    listener: (userId: string, event: SharedSessionEvent) => void
  ): () => void
  /**
   * The user clicked or typed in the tab: the popup of a re-authentication
   * opens there. The calls of a tab do not tell, a hidden tab polls too, and
   * the browser blocks a popup of a tab the user does not act in.
   */
  markActive(): Promise<void>
  /**
   * Whether this worker reaches the homeserver: a long-lived worker may lose
   * its network and still answer everything else (issue #1210).
   */
  probe(homeserverUrl: string): Promise<boolean>
  /** Stops every session here, locally, with no network; then the page moves to a new worker. */
  stopAll(): Promise<void>
}

export interface StartOptions {
  liveKitUrl: string | null
  /** The listener of the suggestions, from the well-known (D74). */
  suggestionsUserId?: string | null
  /** The side service account, from the well-known (invited when a call starts). */
  sideServiceUserId?: string | null
  /** The room on screen in the tab that starts the client. */
  openRoomId?: string | null
  /**
   * How long to wait for the keys store while another owner holds it, in
   * ms, before taking it; without it, not at all. Twake Space replaces the frame of Chat when
   * the user opens another space: the old one may still hold it a moment.
   */
  waitMs?: number
}

/** What a tab serves to the worker under `tab`. */
export interface SharedSessionTab {
  /** Shows the SSO fallback page of Synapse (D20): only a page can. */
  openSsoFallback(url: string): Promise<void>
  /** Reports an error of the worker to the error reporting of the page. */
  report(error: Error, context: DiagnosticContext): Promise<void>
  /**
   * The key of the keys store, read or made in the page: a WebKit shared
   * worker cannot keep the CryptoKey that wraps it (D899).
   */
  readStoreKey(device: StoreKeyDevice): Promise<Uint8Array | null>
  createStoreKey(device: StoreKeyDevice): Promise<Uint8Array | null>
}

interface Running {
  credentials: MatrixCredentials
  services: MatrixServices
  /**
   * The browser closed the keys store under this client (its sends fail for
   * good, D781), or its sync stopped (the screens no longer update). It runs
   * on (the signalling of a call goes through it) until a tab starts the
   * account again, which replaces it.
   */
  isBroken: boolean
  /** Stops the client and frees its keys store, telling no tab. */
  retire(): void
}

// The sessions running, and the starts under way, by user id
const running = new Map<string, Running>()
const starting = new Map<string, Promise<Running>>()
const eventListeners = new Set<
  (userId: string, event: SharedSessionEvent) => void
>()
// The tab the user acted in last, asked for the popup
let lastTab: SharedSessionTab | null = null

// What the worker met that nobody caught goes to the page, which reports it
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

/** The class a stopped sync is reported with: no id, no message. */
const SYNC_STOP_CLASS = {
  'loop-ended': 'SyncLoopEnded',
  'no-response': 'SyncNoResponse'
} as const

function broadcast(userId: string, event: SharedSessionEvent): void {
  for (const listener of eventListeners) listener(userId, event)
}

let isWatchingStore = false
/**
 * One watch of the keys store for the worker, renewed at the next start
 * once it told a closure (a watch tells one). The worker stops nothing then:
 * it marks its clients and tells the tabs, which reload.
 */
function watchStore(): void {
  if (isWatchingStore) return
  isWatchingStore = true
  watchKeysStore({
    indexedDB: self.indexedDB,
    storage: navigator.storage,
    diagnostics,
    onClosed: () => {
      isWatchingStore = false
      // ponytail: a client still starting is not marked; its sends fail
      // until the next closure or reload. Mark `starting` too if it shows.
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
  /** The tab that starts it: it reads and makes the key of the store. */
  tab: SharedSessionTab
): Promise<Running> {
  const { userId } = credentials
  watchStore()
  let services: MatrixServices | null = null
  // Set by onLost, which TypeScript does not follow into the await
  let isLost = false as boolean
  let isRetired = false
  const onLost = (): void => {
    // Its replacement may take the lock before the release is known
    if (isRetired) return
    isLost = true
    services?.session.stop()
    running.delete(userId)
    broadcast(userId, 'taken-over')
  }
  // The tabs of one build share this worker: another owner is the worker of
  // another build, whose tabs reload into this one once it is taken (D124)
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
      // liveKitUrl, the listener, the side service, the room on screen
      ...options,
      diagnostics,
      // Made only here, under the lock: two tabs never make two
      storeKey: {
        read: () => tab.readStoreKey(credentials),
        create: () => tab.createStoreKey(credentials)
      }
    })
  } catch (error) {
    lock.release()
    throw error
  }
  // Taken while the client started: it must not touch the store
  if (isLost) {
    services.session.stop()
    throw new Error(KEYS_STORE_TAKEN)
  }
  const { session } = services
  const forgetEnd = session.subscribeEnd(end => {
    running.delete(userId)
    // The next sign-in of a tab starts a session here again
    lock.release()
    broadcast(userId, end)
  })
  // Unsubscribed at the retire: a late sign of a replaced client is ignored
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
        // Whatever the dead client throws: its replacement needs the store
        lock.release()
      }
    }
  }
  running.set(userId, started)
  broadcast(userId, 'started')
  return started
}

async function probeServer(homeserverUrl: string): Promise<boolean> {
  return await fetch(`${homeserverUrl}/_matrix/client/versions`, {
    signal: AbortSignal.timeout(5000)
  })
    .then(response => response.ok)
    .catch(expected('no answer is the answer, the worker is cut off', false))
}

// No broadcast: the tabs of this worker reload on the new generation
function stopAllSessions(): Promise<void> {
  for (const each of running.values()) each.services.session.stop()
  running.clear()
  starting.clear()
  return Promise.resolve()
}

function serveTab(port: MessagePort): void {
  port.start()
  // What the tab joined, by account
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
    start: async (credentials, options) => {
      const { userId } = credentials
      // Two tabs signing in at once start one session
      const current = running.get(userId)
      if (current) {
        // The same user id on another server is another account
        if (current.credentials.homeserverUrl !== credentials.homeserverUrl) {
          throw new Error('account_mismatch')
        }
        if (!current.isBroken) return current.credentials
        // Replaced before any await: a second tab coming back at the same
        // time finds the start under way, not the dead client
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
    // A worker WebKit relaunched runs none of the accounts of the page that
    // calls it (Sentry 383, 432): the page reloads once it sees it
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
      // expected: the port may be closed, and a report must never throw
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
