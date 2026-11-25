// The browser closed the keys store under the running client (chat-ng,
// 2026-11-21): every send fails until the page loads again. The page reloads
// by itself (D781), after the call of the tab, and never in a loop.
import { type CallControls } from '@/application/useCases/calls'

import { withTimeout } from './deadWorker'
import { flushErrorReporting } from './errorReporting'
import { reloadPage } from './reloadPage'
import { type SessionState, transition } from './sessionMachine'

const RELOADED_KEY = 'twake-chat-store-closed-reloaded'
/**
 * A second closure within this time of a reload leaves the page as it is:
 * a store the browser closes again at once would reload the tab in a loop.
 */
const RELOAD_WINDOW_MS = 10 * 60_000

/** True when this tab session reloaded for a closed store a moment ago. */
function hasReloadedLately(): boolean {
  try {
    const at = Number(sessionStorage.getItem(RELOADED_KEY))
    return Date.now() - at < RELOAD_WINDOW_MS
    // eslint-disable-next-line no-restricted-syntax -- expected: private mode refuses the storage
  } catch {
    return false
  }
}

/** Records the reload; false when the storage refuses (then no reload). */
function markReloaded(): boolean {
  try {
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()))
    return true
    // eslint-disable-next-line no-restricted-syntax -- expected: private mode refuses the storage
  } catch {
    return false
  }
}

type TabCall = Pick<
  CallControls,
  'currentRoomId' | 'frameRoomId' | 'subscribeMembers'
>

// One wait at a time, however many accounts tell the closure
let isWaitingForCall = false

/** Calls `then` at the next change of a call of the tab, once. */
function afterCallChange(calls: readonly TabCall[], then: () => void): void {
  if (isWaitingForCall) return
  isWaitingForCall = true
  const stops = calls.map(each =>
    each.subscribeMembers(() => {
      isWaitingForCall = false
      for (const stop of stops) stop()
      then()
    })
  )
}

/**
 * The report of the closure reaches the page just before the reload, and
 * Sentry sends on its own time: the reload waits for it this long at most.
 */
const REPORT_FLUSH_MS = 2000

// One reload at a time, however many accounts tell the closure meanwhile
let isReloading = false

/**
 * Reloads once the error reporting has sent what it holds, and after
 * `REPORT_FLUSH_MS` whatever it does (no answer, a failure). The mark is
 * written at the reload itself.
 */
function reloadOnceReported(): void {
  if (isReloading) return
  isReloading = true
  const reload = (): void => {
    isReloading = false
    if (markReloaded()) reloadPage()
  }
  void withTimeout(
    flushErrorReporting(REPORT_FLUSH_MS),
    REPORT_FLUSH_MS,
    'report_timeout'
  ).then(reload, reload)
}

/**
 * The keys store of the page closed: reloads it, at the end of the call of
 * the tab when one goes on, and at most once per tab session in 10 minutes
 * (a second closure inside it changes nothing: the failed sends say what
 * they said before).
 *
 * How: the decision is the one of the session machine (`session-ended`,
 * reason `store-closed`); this runs its two effects. The mark is written in
 * `sessionStorage` at the reload, not at the closure, and a tab that cannot
 * write it does not reload. During a call it waits for the next change of
 * the call and decides again, until the call is over. The reload itself
 * waits for the error reporting (`reloadOnceReported`), so from the end of
 * the call when it was put off.
 *
 * Used by: session.tsx (the event of the shared worker, and the watch of the
 * page where it runs the client).
 *
 * @param getState the state of the page, read at each decision
 * @param getCalls the call controls of every account on the page
 */
export function reloadForClosedStore(
  getState: () => SessionState,
  getCalls: () => readonly TabCall[]
): void {
  const calls = getCalls()
  const { effects } = transition(getState(), {
    type: 'session-ended',
    reason: 'store-closed',
    isInCall: calls.some(
      each => (each.currentRoomId() ?? each.frameRoomId()) !== null
    ),
    hasReloaded: hasReloadedLately()
  })
  for (const effect of effects) {
    if (effect.kind === 'reload') reloadOnceReported()
    if (effect.kind === 'reload-after-call') {
      afterCallChange(calls, () => {
        reloadForClosedStore(getState, getCalls)
      })
    }
  }
}
