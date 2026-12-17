import { type CallControls } from '@/application/useCases/calls'
import { ignoreExpected } from '@/domain/expected'

import { withTimeout } from './deadWorker'
import { flushErrorReporting } from './errorReporting'
import { reloadPage } from './reloadPage'
import { type SessionState, transition } from './sessionMachine'

const RELOADED_KEY = 'twake-chat-store-closed-reloaded'
const RELOAD_WINDOW_MS = 10 * 60_000

function hasReloadedLately(): boolean {
  try {
    const at = Number(sessionStorage.getItem(RELOADED_KEY))
    return Date.now() - at < RELOAD_WINDOW_MS
  } catch (error) {
    ignoreExpected(error, 'private mode refuses the storage')
    return false
  }
}

function markReloaded(): boolean {
  try {
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()))
    return true
  } catch (error) {
    ignoreExpected(error, 'private mode refuses the storage')
    return false
  }
}

type TabCall = Pick<
  CallControls,
  'currentRoomId' | 'frameRoomId' | 'subscribeMembers'
>

let isWaitingForCall = false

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

const REPORT_FLUSH_MS = 2000

let isReloading = false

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
