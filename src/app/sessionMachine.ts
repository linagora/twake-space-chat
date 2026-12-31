import { type Sdk } from '@linagora/twake-sdk'

import { type ChatApp } from './createChatApp'
import { accountTransition } from './sessionAccounts'

export interface ReadyAccount {
  app: ChatApp
  userId: string
  homeserverUrl: string
  accountKey: string
  platform: Sdk | null
  isSupervised?: boolean
}

export type SessionState =
  | {
      status: 'loading'
      homeserverUrl: string
      /** The stored account whose last room list stands in for the live one. */
      lastRoomsOf?: { userId: string; homeserverUrl: string }
    }
  /** Another tab of this browser holds the session (its keys store). */
  | { status: 'other-tab' }
  | { status: 'signed-out'; error: string | null }
  | {
      status: 'ready'
      accounts: ReadyAccount[]
      activeUserId: string
      endedUserId: string | null
    }

export type SessionFlag = 'session-ended' | 'no-auto-sign-in'

export type EndReason = 'taken-over' | 'soft' | 'hard' | 'signed-out'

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

interface StoreClosedEvent {
  type: 'session-ended'
  reason: 'store-closed'
  isInCall: boolean
  hasReloaded: boolean
}

type LifecycleEvent =
  | StoreClosedEvent
  /** The session of an account ended, here, in another tab, or was taken. */
  | {
      type: 'session-ended'
      reason: EndReason
      isLeaving: boolean
      isRunning: boolean
    }
  /** The account is forgotten: where its end leads, with what stays. */
  | {
      type: 'account-forgotten'
      reason: Exclude<EndReason, 'taken-over'>
      othersStay: boolean
      isEmbedded: boolean
      isConfiguredServer: boolean
      /** A bot run in the page: it ends with its server account, never a notice. */
      isSupervised: boolean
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
      hasDevice: boolean
      lastUserId: string | null
      homeserverUrl: string
    }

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

function restartEffect(isEmbedded: boolean): SessionEffect {
  return isEmbedded ? { kind: 'reload' } : { kind: 'go-home' }
}

function storeClosedEffects(event: StoreClosedEvent): SessionEffect[] {
  if (event.hasReloaded) return []
  return [{ kind: event.isInCall ? 'reload-after-call' : 'reload' }]
}

function sessionEndedEffects(
  event: Extract<SessionEvent, { type: 'session-ended' }>
): SessionEffect[] {
  if (event.reason === 'store-closed') return storeClosedEffects(event)
  if (event.reason === 'taken-over') return [{ kind: 'reload' }]
  if (event.isLeaving || !event.isRunning) return []
  return [{ kind: 'forget-account', keepDevice: event.reason === 'soft' }]
}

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
              reason:
                event.reason === 'signed-out' || event.isSupervised
                  ? 'signed-out'
                  : 'ended'
            }
          ]
        }
      }
      if (event.reason === 'soft') {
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
        if (event.hasSessionEndedFlag) {
          return { state: endedState, effects: [clearEnded] }
        }
        if (event.hasNoAutoSignInFlag) return { state: SIGNED_OUT, effects: [] }
        return { state: loading, effects: [{ kind: 'silent-sign-in' }] }
      }
      if (event.hasDevice && !event.hasNoAutoSignInFlag) {
        return {
          state: loading,
          effects: [{ kind: 'redirect-sso', userId: event.lastUserId }]
        }
      }
      if (event.hasSessionEndedFlag) {
        return { state: endedState, effects: [clearEnded] }
      }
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
