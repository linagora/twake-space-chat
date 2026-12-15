import { type Sdk } from '@linagora/twake-sdk'

import { type ChatApp } from './createChatApp'
import { accountTransition } from './sessionAccounts'

/** A signed-in account, with the app that serves it. */
export interface ReadyAccount {
  app: ChatApp
  userId: string
  homeserverUrl: string
  /** Keys the cache of the screens: one per account. */
  accountKey: string
  /** The Twake platform of the user, for its bar (D64); null without it. */
  platform: Sdk | null
  /** A bot account of the user, read only until they take over (D943). */
  isSupervised?: boolean
}

export type SessionState =
  | { status: 'loading'; homeserverUrl: string }
  /** Another tab of this browser holds the session (its keys store). */
  | { status: 'other-tab' }
  | { status: 'signed-out'; error: string | null }
  | {
      status: 'ready'
      /** In the order they were added (D373). */
      accounts: ReadyAccount[]
      /** The account on screen. */
      activeUserId: string
      /** An account the server signed out while others stay; null else. */
      endedUserId: string | null
    }

/** The flags of `sessionStorage` that carry a decision to the next load. */
export type SessionFlag = 'session-ended' | 'no-auto-sign-in'

/** Why a session ended, as the worker or the page reports it. */
export type EndReason = 'taken-over' | 'soft' | 'hard' | 'signed-out'

/** What the machine asks the page to do, as data. */
export type SessionEffect =
  | { kind: 'reload' }
  /** Once the call of the tab is over: a reload would drop it. */
  | { kind: 'reload-after-call' }
  | { kind: 'go-home' }
  | { kind: 'redirect-sso'; userId: string | null }
  | { kind: 'silent-sign-in' }
  | { kind: 'forget-account'; keepDevice: boolean }
  /** Out of the page: the maps of the page and the accounts on screen. */
  | { kind: 'drop-account'; reason: 'ended' | 'signed-out' }
  | { kind: 'set-flag'; flag: SessionFlag }
  | { kind: 'clear-flag'; flag: SessionFlag }
  | { kind: 'open-sign-in-popup' }
  | { kind: 'leave-calls-of-others'; userId: string }
  | { kind: 'save-active-account'; userId: string }
  | { kind: 'navigate'; path: string }
  | { kind: 'start-account'; userId: string }

/**
 * The browser closed the keys store under the running client: every send
 * fails until the page loads again (D781).
 */
interface StoreClosedEvent {
  type: 'session-ended'
  reason: 'store-closed'
  /** A call goes on in this tab, drawn by Chat or in the frame of Meet. */
  isInCall: boolean
  /** This tab reloaded for a closed store a moment ago: no reload loop. */
  hasReloaded: boolean
}

type LifecycleEvent =
  | StoreClosedEvent
  /** The session of an account ended, here, in another tab, or was taken. */
  | {
      type: 'session-ended'
      reason: EndReason
      /** The user signs this account out: the end it reports is theirs. */
      isLeaving: boolean
      /** The page still runs the account (the worker may tell twice). */
      isRunning: boolean
    }
  /** The account is forgotten: where its end leads, with what stays. */
  | {
      type: 'account-forgotten'
      reason: Exclude<EndReason, 'taken-over'>
      /** Another account stays on the page, read after the forgetting. */
      othersStay: boolean
      isEmbedded: boolean
      /** The account is of the configured homeserver (the SSO is its own). */
      isConfiguredServer: boolean
      userId: string
    }
  /** The account left the page: drops it from the state. */
  | {
      type: 'account-dropped'
      userId: string
      reason: 'ended' | 'signed-out'
    }
  /** The user signs an account out; `isLast` when no other stays. */
  | { type: 'user-signed-out'; isLast: boolean; isEmbedded: boolean }
  /** Bootstrap found no account to start: what the flags and the device say. */
  | {
      type: 'bootstrap-empty'
      isEmbedded: boolean
      hasSessionEndedFlag: boolean
      hasNoAutoSignInFlag: boolean
      /** A device of a previous sign-in is known. */
      hasDevice: boolean
      lastUserId: string | null
      homeserverUrl: string
    }

/** Sign-in, switch and start of the accounts: see `sessionAccounts.ts`. */
export type AccountEvent =
  | { type: 'sign-in-started'; isEmbedded: boolean }
  | {
      type: 'sign-in-succeeded'
      accounts: ReadyAccount[]
      activeUserId: string
    }
  | { type: 'sign-in-failed'; error: string | null }
  | {
      type: 'switch-account'
      userId: string
      path: string
      isRunning: boolean
      isLeaving: boolean
    }
  /** Another tab joined an account: this one may start it. */
  | {
      type: 'start-requested'
      userId: string
      isEmbedded: boolean
      isAlreadyStarted: boolean
      isStarting: boolean
      isLeaving: boolean
      count: number
    }

export type SessionEvent = LifecycleEvent | AccountEvent

export interface Transition {
  state: SessionState
  effects: SessionEffect[]
}

const SIGNED_OUT: SessionState = { status: 'signed-out', error: null }

/** Back to the start: the room list, or the same room in Twake Space. */
function restartEffect(isEmbedded: boolean): SessionEffect {
  return isEmbedded ? { kind: 'reload' } : { kind: 'go-home' }
}

/** A closed keys store: one reload, never during a call, never in a loop. */
function storeClosedEffects(event: StoreClosedEvent): SessionEffect[] {
  if (event.hasReloaded) return []
  return [{ kind: event.isInCall ? 'reload-after-call' : 'reload' }]
}

/** What the end of a session asks of the page. */
function sessionEndedEffects(
  event: Extract<SessionEvent, { type: 'session-ended' }>
): SessionEffect[] {
  if (event.reason === 'store-closed') return storeClosedEffects(event)
  // The keys store is another tab's now: this one says so
  if (event.reason === 'taken-over') return [{ kind: 'reload' }]
  // The sign-out of the user already chose what shows next; or already
  // gone from the page
  if (event.isLeaving || !event.isRunning) return []
  // Soft logout: the device and its keys stay; signing in again resumes
  return [{ kind: 'forget-account', keepDevice: event.reason === 'soft' }]
}

/** The account leaves the page; the active one moves to the first left. */
function dropped(
  state: SessionState,
  userId: string,
  reason: 'ended' | 'signed-out'
): SessionState {
  if (state.status !== 'ready') return state
  const accounts = state.accounts.filter(account => account.userId !== userId)
  const [first] = accounts
  if (!first) return state
  return {
    ...state,
    accounts,
    activeUserId:
      state.activeUserId === userId ? first.userId : state.activeUserId,
    endedUserId: reason === 'ended' ? userId : state.endedUserId
  }
}

/**
 * The decisions of the session lifecycle, with no side effect: what the page
 * does next is returned as `effects`, run by `session.tsx`. A transition that
 * leaves the page (reload, go-home, redirect-sso) is the last effect.
 */
export function transition(
  state: SessionState,
  event: SessionEvent
): Transition {
  switch (event.type) {
    case 'session-ended':
      return { state, effects: sessionEndedEffects(event) }
    case 'account-forgotten': {
      if (event.othersStay) {
        return {
          state,
          effects: [
            {
              kind: 'drop-account',
              reason: event.reason === 'signed-out' ? 'signed-out' : 'ended'
            }
          ]
        }
      }
      if (event.reason === 'soft') {
        // In Twake Space, silently on the reload
        if (event.isEmbedded) return { state, effects: [{ kind: 'reload' }] }
        return {
          state,
          effects: [
            event.isConfiguredServer
              ? { kind: 'redirect-sso', userId: event.userId }
              : { kind: 'go-home' }
          ]
        }
      }
      const effects: SessionEffect[] = []
      if (event.reason === 'hard') {
        effects.push({ kind: 'set-flag', flag: 'session-ended' })
      }
      effects.push(
        { kind: 'set-flag', flag: 'no-auto-sign-in' },
        restartEffect(event.isEmbedded)
      )
      return { state, effects }
    }
    case 'account-dropped':
      return {
        state: dropped(state, event.userId, event.reason),
        effects: []
      }
    case 'user-signed-out':
      return {
        state,
        effects: event.isLast
          ? [
              { kind: 'set-flag', flag: 'no-auto-sign-in' },
              restartEffect(event.isEmbedded)
            ]
          : []
      }
    case 'bootstrap-empty': {
      const loading: SessionState = {
        status: 'loading',
        homeserverUrl: event.homeserverUrl
      }
      const endedState: SessionState = {
        status: 'signed-out',
        error: 'session-ended'
      }
      const clearEnded: SessionEffect = {
        kind: 'clear-flag',
        flag: 'session-ended'
      }
      if (event.isEmbedded) {
        // In Twake Space, the frame signs in without leaving its page (D39)
        if (event.hasSessionEndedFlag) {
          return { state: endedState, effects: [clearEnded] }
        }
        if (event.hasNoAutoSignInFlag) return { state: SIGNED_OUT, effects: [] }
        return { state: loading, effects: [{ kind: 'silent-sign-in' }] }
      }
      // A device from a previous sign-in: the SSO signs back in silently
      if (event.hasDevice && !event.hasNoAutoSignInFlag) {
        return {
          state: loading,
          effects: [{ kind: 'redirect-sso', userId: event.lastUserId }]
        }
      }
      if (event.hasSessionEndedFlag) {
        return { state: endedState, effects: [clearEnded] }
      }
      // A first visit goes to the SSO too (D722); the welcome page shows only
      // after a deliberate sign-out, the end of a session or a failed sign-in
      if (event.hasNoAutoSignInFlag) return { state: SIGNED_OUT, effects: [] }
      return {
        state: loading,
        effects: [{ kind: 'redirect-sso', userId: event.lastUserId }]
      }
    }
    default:
      return accountTransition(state, event)
  }
}
