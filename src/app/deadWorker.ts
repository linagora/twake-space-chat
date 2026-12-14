// A long-lived shared worker may lose its network (sleep, VPN change) and go
// on answering `running()` while every fetch fails: every new tab reused it
// and sat on the splash forever (issue #1210).
import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'

import { type SharedSessionControl } from './matrixWorker'
import { reloadPage } from './reloadPage'
import { bumpWorkerGeneration } from './workerGeneration'

/** How long the worker may take to start a session before the boot fails (cold starts are slow). */
export const START_TIMEOUT_MS = 60_000
const PROBE_TIMEOUT_MS = 10_000
/** How long a worker may take to answer when the tab shows again. */
const SHOWN_PROBE_MS = 5000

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
    // The race covers a fetch that ignores the abort signal
    const response = await withTimeout(
      fetch(`${homeserverUrl}/_matrix/client/versions`, {
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS)
      }),
      PROBE_TIMEOUT_MS,
      'page_timeout'
    )
    return response.ok
    // eslint-disable-next-line no-restricted-syntax -- expected: no answer from the page either
  } catch {
    return false
  }
}

const RECOVERED_KEY = 'twake-chat-worker-recovered'

/** Forgets the recovery mark: the worker is healthy again. */
function clearRecovered(): void {
  try {
    sessionStorage.removeItem(RECOVERED_KEY)
    // eslint-disable-next-line no-restricted-syntax -- expected: private mode refuses the storage
  } catch {
    // nothing to clear
  }
}

/**
 * The sessions the worker runs, or null when it does not answer within `ms`
 * (a worker stuck mid-start never does).
 */
export async function runningWithin(
  control: SharedSessionControl,
  ms = PROBE_TIMEOUT_MS
): Promise<MatrixCredentials[] | null> {
  return await withTimeout(
    control.running(),
    ms,
    'running_timeout'
    // eslint-disable-next-line no-restricted-syntax -- expected: no answer is reported as null
  ).catch(() => null)
}

/** True when the worker answers its probe in time. */
async function workerAlive(
  control: SharedSessionControl,
  homeserverUrl: string
): Promise<boolean> {
  return await withTimeout(
    control.probe(homeserverUrl),
    PROBE_TIMEOUT_MS,
    'probe_timeout'
    // eslint-disable-next-line no-restricted-syntax -- expected: no answer means a dead worker
  ).catch(() => false)
}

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

/** Stops the worker's sessions, bounded; a worker that cannot stop is left behind by the new name. */
async function stopWithin(control: SharedSessionControl): Promise<void> {
  await withTimeout(
    control.stopAll(),
    PROBE_TIMEOUT_MS,
    'stop_timeout'
    // eslint-disable-next-line no-restricted-syntax -- expected: a worker that cannot stop is left behind by the new name
  ).catch(() => undefined)
}

/**
 * The recovery both entry points share: when the worker does not answer its
 * probe (`hasSession` false skips it: nothing runs to probe) while the page
 * reaches the server, stops its sessions, moves to a new worker name and
 * reloads. Once per tab session. True when it reloads.
 */
async function recoverDeadWorker(
  control: SharedSessionControl,
  homeserverUrl: string,
  hasSession: boolean
): Promise<boolean> {
  // Together: the two checks share one bound
  const [isAlive, pageOk] = await Promise.all([
    hasSession ? workerAlive(control, homeserverUrl) : false,
    pageReaches(homeserverUrl)
  ])
  if (isAlive) clearRecovered()
  if (isAlive || !pageOk || alreadyRecovered()) return false
  // Marked first: a tab that cannot remember would reload in a loop
  if (!markRecovered()) return false
  // Local only: the old worker may linger until its tabs close, and must not
  // keep a second client on the same store
  await stopWithin(control)
  bumpWorkerGeneration(localStorage)
  reloadPage()
  return true
}

/**
 * Checks a worker that already runs a session of `accounts`: when the worker
 * cannot reach the server (or does not answer) while the page can, recovers.
 * True when it reloads. Once per tab session: a second dead worker lets the
 * boot go on (no loop).
 * Used by: startAccounts of session.tsx.
 */
export async function reloadIfWorkerDead(
  control: SharedSessionControl,
  accounts: readonly MatrixCredentials[]
): Promise<boolean> {
  const running = await runningWithin(control)
  const live = running?.find(each =>
    accounts.some(account => account.userId === each.userId)
  )
  // Answered and nothing of ours runs: nothing to check. No answer proves
  // nothing (a start in flight takes long): the probe decides, which does not
  // wait on starts. The page must reach the server too.
  const homeserverUrl = (live ?? (running ? undefined : accounts[0]))
    ?.homeserverUrl
  if (!homeserverUrl) return false
  return await recoverDeadWorker(
    control,
    homeserverUrl,
    Boolean(live) || !running
  )
}

/**
 * Same recovery after the start of the only account failed or timed out: a
 * worker born dead rejects every fetch, so nothing runs for the check above
 * to find. The worker is probed; a healthy one keeps the error.
 * Used by: startOwnedAccount of session.tsx.
 */
export async function reloadIfStartFailed(
  control: SharedSessionControl,
  credentials: MatrixCredentials
): Promise<boolean> {
  return await recoverDeadWorker(control, credentials.homeserverUrl, true)
}

/**
 * The browser may freeze the shared worker with a hidden tab and not bring
 * it back (Dia, 2026-11-25): only the boot probed it. Each time the tab shows
 * again, the page asks the worker what it runs, for `SHOWN_PROBE_MS`; no
 * answer is the recovery of the boot (a new worker and one reload, once per
 * tab session). One probe at a time.
 * WebKit also relaunches a killed worker and reconnects the old page to it
 * (Sentry 383): it answers, but runs none of the accounts of the page, and
 * its answer, even an empty list, is no proof of health. An answer that lacks
 * an account the page still runs calls `onStoreClosed`.
 * Used by: startOwnedAccount of session.tsx.
 *
 * @param accounts the accounts the page still runs in the worker, read at each
 * show and again after the answer (one may have left meanwhile)
 * @param onStoreClosed the page loads again, after its call
 */
export function probeWorkerOnShow(
  control: SharedSessionControl,
  accounts: () => readonly MatrixCredentials[],
  onStoreClosed: () => void
): void {
  let isProbing = false
  document.addEventListener('visibilitychange', () => {
    const [first] = accounts()
    if (document.visibilityState !== 'visible' || isProbing || !first) return
    isProbing = true
    let isGoing = false
    void runningWithin(control, SHOWN_PROBE_MS)
      .then(async running => {
        if (!running)
          return await recoverDeadWorker(control, first.homeserverUrl, true)
        const lacks = accounts().some(
          each => !running.some(other => other.userId === each.userId)
        )
        if (lacks) onStoreClosed()
        return lacks
      })
      .then(reloads => {
        isGoing = reloads
      })
      .finally(() => {
        // A page on its way to a reload does not probe again
        isProbing = isGoing
      })
  })
}
