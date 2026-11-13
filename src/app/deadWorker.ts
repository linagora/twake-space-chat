// A long-lived shared worker may lose its network (sleep, VPN change) and go
// on answering `running()` while every fetch fails: every new tab reused it
// and sat on the splash forever (issue #1210).
import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'

import { type SharedSessionControl } from './matrixWorker'
import { reloadPage } from './reloadPage'
import { bumpWorkerGeneration } from './workerGeneration'

/** How long the worker may take to start a session before the boot fails. */
export const START_TIMEOUT_MS = 20_000
const PROBE_TIMEOUT_MS = 10_000

/** Rejects with `message` when `work` has not settled after `ms`. */
export async function withTimeout<T>(
  work: Promise<T>,
  ms: number,
  message: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(message))
    }, ms)
  })
  try {
    return await Promise.race([work, late])
  } finally {
    clearTimeout(timer)
  }
}

async function pageReaches(homeserverUrl: string): Promise<boolean> {
  try {
    const response = await fetch(`${homeserverUrl}/_matrix/client/versions`)
    return response.ok
    // eslint-disable-next-line no-restricted-syntax -- expected: no answer from the page either
  } catch {
    return false
  }
}

const RECOVERED_KEY = 'twake-chat-worker-recovered'

/** True when this tab session already recovered once (no reload loop). */
function alreadyRecovered(): boolean {
  try {
    return sessionStorage.getItem(RECOVERED_KEY) !== null
    // eslint-disable-next-line no-restricted-syntax -- expected: private mode refuses the storage
  } catch {
    return false
  }
}

/** Records the recovery; false when the storage refuses (then no reload). */
function markRecovered(): boolean {
  try {
    sessionStorage.setItem(RECOVERED_KEY, '1')
    return true
    // eslint-disable-next-line no-restricted-syntax -- expected: private mode refuses the storage
  } catch {
    return false
  }
}

/**
 * Checks a worker that already runs a session of `accounts`: when the worker
 * cannot reach the server (or does not answer) while the page can, stops its
 * sessions, moves to a new worker name and reloads. True when it reloads.
 * Once per tab session: a second dead worker lets the boot go on (no loop).
 * Used by: startAccounts of session.tsx.
 */
export async function reloadIfWorkerDead(
  control: SharedSessionControl,
  accounts: readonly MatrixCredentials[]
): Promise<boolean> {
  const live = (await control.running()).find(each =>
    accounts.some(account => account.userId === each.userId)
  )
  if (!live) return false
  const isAlive = await withTimeout(
    control.probe(live.homeserverUrl),
    PROBE_TIMEOUT_MS,
    'probe_timeout'
    // eslint-disable-next-line no-restricted-syntax -- expected: no answer means a dead worker
  ).catch(() => false)
  if (isAlive || !(await pageReaches(live.homeserverUrl))) return false
  if (alreadyRecovered()) return false
  // Local only: the old worker may linger until its tabs close, and must not
  // keep a second client on the same store
  await withTimeout(
    control.stopAll(),
    PROBE_TIMEOUT_MS,
    'stop_timeout'
    // eslint-disable-next-line no-restricted-syntax -- expected: a worker that cannot stop is left behind by the new name
  ).catch(() => undefined)
  if (!markRecovered()) return false
  bumpWorkerGeneration(localStorage)
  reloadPage()
  return true
}
