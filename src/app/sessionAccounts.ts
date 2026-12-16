import {
  type AccountEvent,
  type SessionEffect,
  type SessionState,
  type Transition
} from './sessionMachine'

/** Most accounts at once (D373). */
export const MAX_ACCOUNTS = 5

const clearPause: SessionEffect = {
  kind: 'clear-flag',
  flag: 'no-auto-sign-in'
}

function signInStarted(state: SessionState, isEmbedded: boolean): Transition {
  if (state.status !== 'signed-out') return { state, effects: [] }
  return {
    state,
    effects: [
      clearPause,
      isEmbedded
        ? { kind: 'open-sign-in-popup' }
        : { kind: 'redirect-sso', userId: null }
    ]
  }
}

function signInSucceeded(
  state: SessionState,
  event: Extract<AccountEvent, { type: 'sign-in-succeeded' }>
): Transition {
  const kept =
    state.status === 'ready'
      ? state.accounts.filter(
          a => !event.accounts.some(n => n.userId === a.userId)
        )
      : []
  return {
    state: {
      status: 'ready',
      accounts:
        state.status === 'ready'
          ? [...kept, ...event.accounts]
          : event.accounts,
      activeUserId: event.activeUserId,
      endedUserId: null
    },
    effects: []
  }
}

function switchAccount(
  state: SessionState,
  event: Extract<AccountEvent, { type: 'switch-account' }>
): Transition {
  const known =
    state.status === 'ready' &&
    state.accounts.some(a => a.userId === event.userId)
  if (
    state.status !== 'ready' ||
    !known ||
    !event.isRunning ||
    event.isLeaving
  ) {
    return { state, effects: [] }
  }
  return {
    state: { ...state, activeUserId: event.userId, endedUserId: null },
    effects: [
      { kind: 'leave-calls-of-others', userId: event.userId },
      { kind: 'save-active-account', userId: event.userId },
      { kind: 'navigate', path: event.path }
    ]
  }
}

function startRequested(
  state: SessionState,
  event: Extract<AccountEvent, { type: 'start-requested' }>
): Transition {
  const blocked =
    event.isAlreadyStarted ||
    event.isStarting ||
    event.isLeaving ||
    event.isEmbedded ||
    event.count >= MAX_ACCOUNTS
  return {
    state,
    effects: blocked ? [] : [{ kind: 'start-account', userId: event.userId }]
  }
}

/** Sign-in, switch and start of accounts; any other event changes nothing. */
export function accountTransition(
  state: SessionState,
  event: { type: string }
): Transition {
  const e = event as AccountEvent
  switch (e.type) {
    case 'sign-in-started':
      return signInStarted(state, e.isEmbedded)
    case 'sign-in-succeeded':
      return signInSucceeded(state, e)
    case 'sign-in-failed':
      return state.status === 'ready'
        ? { state, effects: [] }
        : { state: { status: 'signed-out', error: e.error }, effects: [] }
    case 'switch-account':
      return switchAccount(state, e)
    case 'start-requested':
      return startRequested(state, e)
    default:
      return { state, effects: [] }
  }
}
