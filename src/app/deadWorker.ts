import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'
import { expected, ignoreExpected } from '@/domain/expected'

import { type SharedSessionControl } from './matrixWorker'
import { reloadPage } from './reloadPage'
import { bumpWorkerGeneration } from './workerGeneration'

export const START_TIMEOUT_MS = 60_000
const PROBE_TIMEOUT_MS = 10_000
const SHOWN_PROBE_MS = 5000
export const PROBE_EVERY_MS = 60_000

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

async function pageReaches(url: string, init?: RequestInit): Promise<boolean> {
  try {
    const response = await withTimeout(
      fetch(url, { ...init, signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) }),
      PROBE_TIMEOUT_MS,
      'page_timeout'
    )
    return response.ok
  } catch (error) {
    ignoreExpected(error, 'no answer from the page either')
    return false
  }
}

const pageReachesServer = (homeserverUrl: string): Promise<boolean> =>
  pageReaches(`${homeserverUrl}/_matrix/client/versions`)

// A worker that answers nothing is dead whatever the homeserver says: only the
// reload needs the network. The connection to the homeserver, kept open by the
// sync, may itself have died in the same sleep and leave a request hanging.
const pageReachesApp = (): Promise<boolean> =>
  pageReaches(`${window.location.origin}/`, {
    method: 'HEAD',
    cache: 'no-store'
  })

const RECOVERED_KEY = 'twake-chat-worker-recovered'
const RECOVERY_WINDOW_MS = 10 * 60_000

function clearRecovered(): void {
  try {
    sessionStorage.removeItem(RECOVERED_KEY)
  } catch (error) {
    ignoreExpected(error, 'private mode refuses the storage')
    // nothing to clear
  }
}

export async function runningWithin(
  control: SharedSessionControl,
  ms = PROBE_TIMEOUT_MS
): Promise<MatrixCredentials[] | null> {
  return await withTimeout(control.running(), ms, 'running_timeout').catch(
    expected('no answer is reported as null', null)
  )
}

async function workerState(
  control: SharedSessionControl,
  homeserverUrl: string
): Promise<'alive' | 'cut-off' | 'silent'> {
  return await withTimeout(
    control.probe(homeserverUrl),
    PROBE_TIMEOUT_MS,
    'probe_timeout'
  ).then(
    isAlive => (isAlive ? 'alive' : 'cut-off'),
    expected('no answer means a dead worker', 'silent')
  )
}

function recoveredLately(): boolean {
  try {
    const at = Number(sessionStorage.getItem(RECOVERED_KEY))
    return Date.now() - at < RECOVERY_WINDOW_MS
  } catch (error) {
    ignoreExpected(error, 'private mode refuses the storage')
    return false
  }
}

function markRecovered(): boolean {
  try {
    sessionStorage.setItem(RECOVERED_KEY, String(Date.now()))
    return true
  } catch (error) {
    ignoreExpected(error, 'private mode refuses the storage')
    return false
  }
}

async function stopWithin(control: SharedSessionControl): Promise<void> {
  await withTimeout(control.stopAll(), PROBE_TIMEOUT_MS, 'stop_timeout').catch(
    expected('a worker that cannot stop is left behind by the new name')
  )
}

async function recoverDeadWorker(
  control: SharedSessionControl,
  homeserverUrl: string,
  hasSession: boolean
): Promise<boolean> {
  const worker = hasSession
    ? await workerState(control, homeserverUrl)
    : 'cut-off'
  if (worker === 'alive') {
    clearRecovered()
    return false
  }
  if (recoveredLately()) return false
  const canReload =
    worker === 'silent'
      ? await pageReachesApp()
      : await pageReachesServer(homeserverUrl)
  if (!canReload) return false
  if (!markRecovered()) return false
  const stopped = stopWithin(control)
  if (worker === 'cut-off') await stopped
  bumpWorkerGeneration(localStorage)
  reloadPage()
  return true
}

export async function reloadIfWorkerDead(
  control: SharedSessionControl,
  accounts: readonly MatrixCredentials[]
): Promise<boolean> {
  const running = await runningWithin(control)
  const live = running?.find(each =>
    accounts.some(account => account.userId === each.userId)
  )
  const homeserverUrl = (live ?? (running ? undefined : accounts[0]))
    ?.homeserverUrl
  if (!homeserverUrl) return false
  return await recoverDeadWorker(
    control,
    homeserverUrl,
    Boolean(live) || !running
  )
}

export async function reloadIfStartFailed(
  control: SharedSessionControl,
  credentials: MatrixCredentials
): Promise<boolean> {
  return await recoverDeadWorker(control, credentials.homeserverUrl, true)
}

export function probeWorkerOnShow(
  control: SharedSessionControl,
  accounts: () => readonly MatrixCredentials[],
  onStoreClosed: () => void
): void {
  let isProbing = false
  const probe = (): void => {
    const [first] = accounts()
    if (document.visibilityState !== 'visible' || isProbing || !first) return
    isProbing = true
    void runningWithin(control, SHOWN_PROBE_MS)
      .then(running => {
        if (!running)
          return recoverDeadWorker(control, first.homeserverUrl, true)
        const lacks = accounts().some(
          each => !running.some(other => other.userId === each.userId)
        )
        if (lacks) onStoreClosed()
        return undefined
      })
      .finally(() => {
        isProbing = false
      })
  }
  document.addEventListener('visibilitychange', probe)
  // A tab that stays visible gets no visibilitychange after the worker dies,
  // and a frozen or cached page wakes with focus, online or pageshow instead.
  for (const type of ['focus', 'online', 'pageshow'])
    window.addEventListener(type, probe)
  setInterval(probe, PROBE_EVERY_MS)
}
