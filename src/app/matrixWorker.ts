// The shared worker of the tabs (DECISION.md D19): the one Matrix client of
// the browser, its keys store and its search index. Every tab of the app is
// a view on it, through `rpc.ts`; the first tab that signs in starts it, the
// next ones find it running.
import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'
import { type Calls } from '@/application/ports/Calls'

import {
  openDeviceSearchIndex,
  startMatrixServices,
  type MatrixServices,
  type SessionEnd
} from './matrixSession'
import { connectRpc } from './rpc'
import { holdStoreLock } from './storeLock'

/** Sent to the tabs: the session ended, or another owner took the keys. */
export type SharedSessionEvent = SessionEnd | 'taken-over'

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
   * Starts the session, or answers the one already running. The keys store
   * held by another owner (the worker of another build of the app) is taken
   * from it: its tabs reload into this build (D124).
   */
  start(
    credentials: MatrixCredentials,
    options: StartOptions
  ): Promise<MatrixCredentials>
  subscribeEvents(listener: (event: SharedSessionEvent) => void): () => void
  /**
   * The user clicked or typed in the tab: the popup of a re-authentication
   * opens there. The calls of a tab do not tell, a hidden tab polls too, and
   * the browser blocks a popup of a tab the user does not act in.
   */
  markActive(): Promise<void>
}

export interface StartOptions {
  liveKitUrl: string | null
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
}

interface Running {
  credentials: MatrixCredentials
  services: MatrixServices
}

// The session running, and the start under way
let current: Running | null = null
let starting: Promise<Running> | null = null
const eventListeners = new Set<(event: SharedSessionEvent) => void>()
// The tab the user acted in last, asked for the popup
let lastTab: SharedSessionTab | null = null

function broadcast(event: SharedSessionEvent): void {
  for (const listener of eventListeners) listener(event)
}

async function startRunning(
  credentials: MatrixCredentials,
  options: StartOptions
): Promise<Running> {
  let services: MatrixServices | null = null
  // Set by onLost, which TypeScript does not follow into the await
  let isLost = false as boolean
  const onLost = (): void => {
    isLost = true
    services?.session.stop()
    current = null
    broadcast('taken-over')
  }
  // The tabs of one build share this worker: another owner is the worker of
  // another build, whose tabs reload into this one once it is taken (D124)
  const lock =
    (await holdStoreLock(
      credentials.homeserverUrl,
      options.waitMs !== undefined
        ? { signal: AbortSignal.timeout(options.waitMs) }
        : { ifAvailable: true },
      onLost
    )) ??
    (await holdStoreLock(credentials.homeserverUrl, { steal: true }, onLost))
  if (!lock) throw new Error('keys_store_unavailable')
  try {
    services = await startMatrixServices(credentials, {
      openSearchIndex: key => openDeviceSearchIndex(credentials, key),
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
  // Taken while the client started: it must not touch the store
  if (isLost) {
    services.session.stop()
    throw new Error('keys_store_taken')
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
      if (current) return current.credentials
      starting ??= startRunning(credentials, options).finally(() => {
        starting = null
      })
      return (await starting).credentials
    },
    subscribeEvents: listener => {
      eventListeners.add(listener)
      return () => eventListeners.delete(listener)
    },
    markActive: () => {
      lastTab = tab
      return Promise.resolve()
    }
  }
  const rpc = connectRpc<{ tab: SharedSessionTab }>(port, target => {
    lastTab ??= tab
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
