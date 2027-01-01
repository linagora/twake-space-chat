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

async function pageReaches(homeserverUrl: string): Promise<boolean> {
  try {
    const response = await withTimeout(
      fetch(`${homeserverUrl}/_matrix/client/versions`, {
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS)
      }),
      PROBE_TIMEOUT_MS,
      'page_timeout'
    )
    return response.ok
  } catch (error) {
    ignoreExpected(error, 'no answer from the page either')
    return false
  }
}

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

async function workerAlive(
  control: SharedSessionControl,
  homeserverUrl: string
): Promise<boolean> {
  return await withTimeout(
    control.probe(homeserverUrl),
    PROBE_TIMEOUT_MS,
    'probe_timeout'
  ).catch(expected('no answer means a dead worker', false))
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
  const [isAlive, pageOk] = await Promise.all([
    hasSession ? workerAlive(control, homeserverUrl) : false,
    pageReaches(homeserverUrl)
  ])
  if (isAlive) clearRecovered()
  if (isAlive || !pageOk || recoveredLately()) return false
  if (!markRecovered()) return false
  await stopWithin(control)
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
