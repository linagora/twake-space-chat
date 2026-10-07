// The shared worker of the tabs (DECISION.md D19): the one Matrix client of
// the browser, its keys store and its search index. Every tab of the app is
// a view on it, through `rpc.ts`; the first tab that signs in starts it, the
// next ones find it running.
import { IndexedDbSearchIndex } from '@/adapters/indexeddb/IndexedDbSearchIndex'
import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'
import { type Calls } from '@/application/ports/Calls'

import {
  searchIndexName,
  startMatrixServices,
  type MatrixServices,
  type SessionEnd
} from './matrixSession'
import { connectRpc } from './rpc'

/** Sent to the tabs: the session ended, or another owner took the keys. */
export type SharedSessionEvent = SessionEnd | 'taken-over'

export type StartResult =
  { ok: true; credentials: MatrixCredentials } | { ok: false }

/** What the worker serves to a tab under `control`. */
export interface SharedSessionControl {
  /**
   * Names the Web Lock the tab holds as long as it lives: the worker learns
   * so that it closed, and drops what it had subscribed or joined.
   */
  attach(tabLock: string): Promise<void>
  /** The session running here; null before a tab signs in. */
  current(): Promise<MatrixCredentials | null>
  /**
   * Starts the session, or answers the one already running. Not ok when the
   * keys store belongs to another owner (an older version of the app).
   */
  start(
    credentials: MatrixCredentials,
    options: { liveKitUrl: string | null; steal: boolean }
  ): Promise<StartResult>
  subscribeEvents(listener: (event: SharedSessionEvent) => void): () => void
}

/** What a tab serves to the worker under `tab`. */
export interface SharedSessionTab {
  /** Shows the SSO fallback page of Synapse (D20): only a page can. */
  openSsoFallback(url: string): Promise<void>
}

interface Running {
  credentials: MatrixCredentials
  services: MatrixServices
}

// The session running, and the start under way
let current: Running | null = null
let starting: Promise<Running | null> | null = null
const eventListeners = new Set<(event: SharedSessionEvent) => void>()
// The tab that called last: the one the user acts in, asked for the popup
let lastTab: SharedSessionTab | null = null

function broadcast(event: SharedSessionEvent): void {
  for (const listener of eventListeners) listener(event)
}

/**
 * The lock of the keys store, held until `release` or until another owner
 * steals it. Null when another owner holds it.
 */
function holdStoreLock(
  name: string,
  steal: boolean,
  onLost: () => void
): Promise<{ release: () => void } | null> {
  let release = (): void => undefined
  const held = new Promise<void>(resolve => {
    release = resolve
  })
  let isHeld = false
  return new Promise(resolve => {
    navigator.locks
      .request(name, steal ? { steal: true } : { ifAvailable: true }, lock => {
        if (!lock) {
          resolve(null)
          return undefined
        }
        isHeld = true
        resolve({ release })
        return held
      })
      .catch(() => {
        if (isHeld) onLost()
        else resolve(null)
      })
  })
}

async function startRunning(
  credentials: MatrixCredentials,
  options: { liveKitUrl: string | null; steal: boolean }
): Promise<Running | null> {
  let services: MatrixServices | null = null
  const lock = await holdStoreLock(
    `twake-chat:${credentials.homeserverUrl}`,
    options.steal,
    () => {
      services?.session.stop()
      current = null
      broadcast('taken-over')
    }
  )
  if (!lock) return null
  const name = searchIndexName(credentials)
  const index = new IndexedDbSearchIndex(name)
  try {
    services = await startMatrixServices(credentials, {
      searchIndex: {
        index,
        delete: async () => {
          await index.close().catch(() => undefined)
          indexedDB.deleteDatabase(name)
        }
      },
      openSsoFallback: url =>
        lastTab
          ? lastTab.openSsoFallback(url)
          : Promise.reject(new Error('reauthentication_cancelled')),
      liveKitUrl: options.liveKitUrl
    })
  } catch (error) {
    lock.release()
    throw error
  }
  services.session.subscribeEnd(end => {
    current = null
    // The next sign-in of a tab starts a session here again
    lock.release()
    broadcast(end)
  })
  current = { credentials, services }
  return current
}

/** The calls of a tab: what it joined is left when it closes. */
function trackJoins(calls: Calls, joined: Set<string>): Calls {
  return new Proxy(calls, {
    get: (target, key, receiver) => {
      if (key === 'saveJoin') {
        return async (...args: Parameters<Calls['saveJoin']>) => {
          const result = await target.saveJoin(...args)
          if (result.ok) joined.add(args[0])
          return result
        }
      }
      if (key === 'saveLeave') {
        return (roomId: string) => {
          joined.delete(roomId)
          return target.saveLeave(roomId)
        }
      }
      const value: unknown = Reflect.get(target, key, receiver)
      return typeof value === 'function'
        ? (value as (...args: unknown[]) => unknown).bind(target)
        : value
    }
  })
}

function serveTab(port: MessagePort): void {
  port.start()
  const joined = new Set<string>()
  let tracked: { services: MatrixServices; calls: Calls } | null = null
  let tab: SharedSessionTab | null = null
  const control: SharedSessionControl = {
    attach: tabLock => {
      void navigator.locks.request(tabLock, async () => {
        rpc.dispose()
        if (lastTab === tab) lastTab = null
        for (const roomId of joined) {
          await current?.services.calls.saveLeave(roomId).catch(() => undefined)
        }
        port.close()
      })
      return Promise.resolve()
    },
    current: async () => {
      await starting
      return current?.credentials ?? null
    },
    start: async (credentials, options) => {
      // Two tabs signing in at once start one session
      if (!current) {
        starting ??= startRunning(credentials, options).finally(() => {
          starting = null
        })
      }
      const started = current ?? (await starting)
      return started
        ? { ok: true, credentials: started.credentials }
        : { ok: false }
    },
    subscribeEvents: listener => {
      eventListeners.add(listener)
      return () => eventListeners.delete(listener)
    }
  }
  const rpc = connectRpc<{ tab: SharedSessionTab }>(port, target => {
    lastTab = tab
    if (target === 'control') return control
    const services = current?.services
    if (!services) return undefined
    if (target !== 'calls') return services[target as keyof MatrixServices]
    if (tracked?.services !== services) {
      tracked = { services, calls: trackJoins(services.calls, joined) }
    }
    return tracked.calls
  })
  tab = rpc.remote('tab')
}

self.addEventListener('connect', event => {
  const port = (event as MessageEvent).ports[0]
  if (port) serveTab(port)
})
