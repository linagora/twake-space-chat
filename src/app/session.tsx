import {
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'

import { OpenIdFetch } from '@/adapters/OpenIdFetch'
import { clearContactNamesCache } from '@/adapters/browser/StorageContactNamesCache'
import { clearRoomListCache } from '@/adapters/browser/StorageRoomListCache'
import { WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import {
  discoverLogin,
  sameHomeserver,
  servesUser,
  type LoginChoices
} from '@/adapters/matrix/discoverHomeserver'
import {
  buildSsoLoginUrl,
  claimLoginToken,
  forgetDeviceId,
  loginWithPassword,
  loginWithToken,
  readDeviceId,
  readLoginToken,
  saveDeviceId,
  type MatrixCredentials
} from '@/adapters/matrix/matrixLogin'
import {
  forgetPersistentSession,
  STORE_KEY_UNREADABLE,
  indexedDbSessionVault,
  readPersistentSessions,
  saveActiveSession,
  storePersistentSession
} from '@/adapters/matrix/persistentSession'
import {
  isSessionValid,
  readRetryAfterSeconds,
  signOutCredentials
} from '@/adapters/matrix/sessionStore'
import {
  DEVICE_KEYS_DIVERGED,
  REKEY_MESSAGE,
  isKeysStoreTaken
} from '@/adapters/matrix/storeKey'
import { discoverTwakeServices } from '@/adapters/tom/discoverTwakeServices'
import { STORAGE_KEYS } from '@/domain/extensions'
import { clearDrafts } from '@/ui/drafts'

import { ownsWorkplaceBy, pickEmbeddedAccount } from './accountRules'
import { type AppConfig } from './config'
import { type ChatApp } from './createChatApp'
import { reportCspBlock } from './cspBlocked'
import {
  probeWorkerOnShow,
  reloadIfStartFailed,
  reloadIfWorkerDead,
  runningWithin,
  START_TIMEOUT_MS,
  withTimeout
} from './deadWorker'
import { deviceDisplayName } from './deviceName'
import {
  isEmbedded,
  signInInPopup,
  signInSilently,
  signInWithPopup
} from './embedSignIn'
import { reportDiagnostic } from './errorReporting'
import { watchKeysStore } from './keysStoreWatch'
import { refuseForeignLoginToken } from './loginTokenGuard'
import { type MatrixServices } from './matrixSession'
import { type SharedSessionEvent } from './matrixWorker'
import { assignPage, replacePage } from './navigatePage'
import { roomIdOfPath } from './openRoom'
import { reloadPage } from './reloadPage'
import { toLocalPath } from './returnTo'
import { planAllowsScribe } from './scribeOffered'
import { MAX_ACCOUNTS } from './sessionAccounts'
import { SessionContext } from './sessionContext'
import {
  transition,
  type ReadyAccount,
  type SessionEffect,
  type SessionFlag,
  type SessionState
} from './sessionMachine'
import { connectSharedSession } from './sharedSession'
import { openSsoFallbackWindow } from './ssoFallbackWindow'
import { newSsoState, takeSsoState } from './ssoState'
import { markOnce, START_MARKS } from './startMarks'
import { reloadForClosedStore } from './storeClosedReload'
import { holdStoreLock } from './storeLock'
import { clearThumbnailCache } from './thumbnailCache'
import {
  completeTwakeSso,
  platformOf,
  signInTwakeSso,
  twakeSsoAsked,
  twakeSsoOf
} from './twakeSso'
import { wireChatApp } from './wireChatApp'

export type { LoginChoices } from '@/adapters/matrix/discoverHomeserver'

const RETURN_TO_KEY = STORAGE_KEYS.returnTo
// Set at sign-out: the page must not sign back in by itself
const NO_AUTO_SIGN_IN_KEY = STORAGE_KEYS.noAutoSignIn
const CALLBACK_PATH = '/callback'
// The SSO of an added account comes back there, never on a path the
// Synapse of the deployment trusts without asking (docs/deploy.md)
const ADD_ACCOUNT_CALLBACK_PATH = '/accounts/callback'
// Set when the server ended the session: the sign-in screen says why
const SESSION_ENDED_KEY = STORAGE_KEYS.sessionEnded
// The account a sign-in through the redirect is for, when the app knows it:
// its device is asked again
const SIGN_IN_USER_KEY = STORAGE_KEYS.signInUser

/** What names an account: its user id, on its homeserver. */
type AccountOf = Pick<
  MatrixCredentials,
  'homeserverUrl' | 'userId' | 'isSupervised'
>

/** Accounts at most in one browser (D373). */
export { MAX_ACCOUNTS }

// The Matrix sessions outlive the tabs, sealed in IndexedDB (D72)
const sessionVault = indexedDbSessionVault()

export type { ReadyAccount } from './sessionMachine'

export interface SessionApi {
  state: SessionState
  signIn: () => void
  /** Signs the account on screen out; the others stay. */
  signOut: () => Promise<void>
  /** Signs every account out. */
  signOutAll: () => Promise<void>
  /** Uses the session in this tab; the other tab gives it up. */
  takeOver: () => void
  /** Puts another account on screen, at `path`. */
  switchAccount: (userId: string, path?: string) => void
  /** The notice of an account the server signed out was read. */
  dismissEnded: () => void
  /** Where an account of a server name or a user id signs in (D373). */
  discoverLogin: (input: string) => Promise<LoginChoices>
  /**
   * Adds an account through the SSO of its homeserver, in a popup: call it
   * from a click. `idpId` picks a provider of the homeserver.
   */
  addAccountWithSso: (
    choices: LoginChoices,
    idpId: string | null
  ) => Promise<void>
  addAccountWithPassword: (
    choices: LoginChoices,
    user: string,
    password: string
  ) => Promise<void>
  /**
   * Adds a bot account of the user from its SUPERVISION credentials (D946):
   * no sign-in, kept supervised (read only), the account on screen stays.
   * Rejects `too_many_accounts` or `account_already_added`.
   */
  addSupervisedAccount: (
    credentials: Omit<MatrixCredentials, 'isSupervised'>
  ) => Promise<ReadyAccount>
  /**
   * Takes a supervised bot account out of this browser (D946): its client
   * stops, its session is forgotten and its slot is free again. A person's
   * account is never removed this way.
   */
  removeSupervisedAccount: (userId: string) => Promise<void>
  /**
   * Signs in at the Twake SSO in a popup, for the bot accounts (D946): their
   * token lives in memory and a deployment without Drive never asked for it.
   */
  signInTwakeSso: () => Promise<void>
}

// What signs each account out, and its app, by user id
const stops = new Map<string, () => Promise<void>>()
const apps = new Map<string, ChatApp>()
// Accounts the user signs out: the end their session reports is theirs
const leaving = new Set<string>()
// The state of the page, changed by the end of a session too
let setSessionState:
  ((update: (state: SessionState) => SessionState) => void) | null = null
// The state last rendered: the machine takes it, the decisions of an end
// do not read it. ponytail: module-level for now (issue #737, step 4)
let pageState: SessionState = { status: 'loading', homeserverUrl: '' }

// Set in the tab that asks another one to give the keys store up
const TAKE_OVER_KEY = STORAGE_KEYS.takeOver

// Twake Space replaces the frame of Chat when the user opens another space
// (ADR 010): the old frame may still hold the lock for a moment
const EMBED_LOCK_WAIT_MS = 5_000

/**
 * One tab owns the keys store of a device (D19), as long as the page lives;
 * `steal` takes it from the other tab, which then reloads and shows that
 * this one took over. True when this tab holds it.
 */
async function holdTabLock(
  credentials: MatrixCredentials,
  steal: boolean
): Promise<boolean> {
  // ponytail: browsers without Web Locks (none supported today) share the store
  if (!('locks' in navigator)) return true
  const lock = await holdStoreLock(
    credentials,
    steal
      ? { steal: true }
      : isEmbedded()
        ? { signal: AbortSignal.timeout(EMBED_LOCK_WAIT_MS) }
        : { ifAvailable: true },
    // Stolen by another tab: this one stops using the store at once
    () => {
      window.location.reload()
    }
  )
  return lock !== null
}

/** Back to the start: the room list, or the same room in Twake Space. */
function restart(): void {
  if (isEmbedded()) window.location.reload()
  else window.location.assign('/')
}

/**
 * Whether the Twake SSO of the page is this account (D373): its workplace
 * (Drive, Mail, scribe, platform bar) never serves another one. The SSO
 * names the user by its `sub` or the part of its e-mail before the @, as
 * the localpart of the Matrix id; when it names another one, the only
 * account of the configured homeserver keeps the workplace all the same (the
 * real identity provider may name its users otherwise). Signed out at the
 * SSO, the first account of the configured homeserver has it, as before
 * multi-account (it signs in at the SSO when Drive asks). `anywhere` are the
 * accounts of the browser, those not started yet too.
 */
function ownsWorkplace(
  config: AppConfig,
  credentials: MatrixCredentials,
  before: readonly AccountOf[],
  anywhere: readonly AccountOf[]
): boolean {
  // A bot is not a person of the workplace (D946)
  if (credentials.isSupervised) return false
  if (!sameHomeserver(credentials.homeserverUrl, config.homeserverUrl))
    return false
  const sso = twakeSsoOf(config)
  const names = sso?.isAuthenticated()
    ? [sso.getSubject(), sso.getEmail()?.split('@')[0]].filter(
        (name): name is string => Boolean(name)
      )
    : []
  const ofServer = (list: readonly AccountOf[]): number =>
    list.filter(
      other =>
        other.userId !== credentials.userId &&
        !other.isSupervised &&
        sameHomeserver(other.homeserverUrl, config.homeserverUrl)
    ).length
  return ownsWorkplaceBy(names, localpartOf(credentials.userId), {
    before: ofServer(before),
    anywhere: ofServer(anywhere)
  })
}

function localpartOf(userId: string): string {
  return userId.replace(/^@/, '').split(':')[0] ?? ''
}

/** Forgets what this browser keeps of an account. */
async function forgetAccount(
  credentials: AccountOf,
  keepDevice: boolean
): Promise<void> {
  await forgetPersistentSession(sessionVault, credentials.userId)
  if (!keepDevice) forgetDeviceId(localStorage, credentials)
  clearRoomListCache(localStorage, credentials.userId)
  clearContactNamesCache(localStorage, credentials.userId)
  clearDrafts(sessionStorage, credentials.userId)
  // Its own store: the other accounts of this browser keep theirs
  await clearThumbnailCache(credentials.userId)
}

/**
 * Ends an account the user leaves: its client stops, its session and what
 * it kept are forgotten. Its end is the user's (`leaving`).
 */
async function endAccount(account: AccountOf): Promise<void> {
  leaving.add(account.userId)
  const stop = stops.get(account.userId)
  stops.delete(account.userId)
  apps.delete(account.userId)
  try {
    await stop?.()
  } catch {
    // The session ends here whatever the server says
  }
  await forgetAccount(account, false)
}

function readyState(
  state: SessionState
): Extract<SessionState, { status: 'ready' }> | null {
  return state.status === 'ready' ? state : null
}

const FLAG_KEYS: Record<SessionFlag, string> = {
  'session-ended': SESSION_ENDED_KEY,
  'no-auto-sign-in': NO_AUTO_SIGN_IN_KEY
}

/** Runs the effects the machine asked for, in order. */
async function runEffects(
  config: AppConfig,
  credentials: AccountOf,
  effects: readonly SessionEffect[]
): Promise<void> {
  for (const effect of effects) {
    switch (effect.kind) {
      case 'reload':
        reloadPage()
        break
      case 'go-home':
        window.location.assign('/')
        break
      case 'redirect-sso':
        redirectToSso(config, effect.userId ?? undefined, true)
        break
      case 'silent-sign-in':
        // Run by `bootstrap`, which goes on with the sign-in
        break
      case 'forget-account':
        await forgetAccount(credentials, effect.keepDevice)
        break
      case 'drop-account':
        dropAccount(credentials.userId, effect.reason)
        break
      case 'set-flag':
        sessionStorage.setItem(FLAG_KEYS[effect.flag], '1')
        break
      case 'clear-flag':
        sessionStorage.removeItem(FLAG_KEYS[effect.flag])
        break
    }
  }
}

/** Signs in again through the SSO, when the account is of the configured homeserver. */
function signInAgain(config: AppConfig, credentials: MatrixCredentials): void {
  if (isEmbedded()) window.location.reload()
  else if (sameHomeserver(credentials.homeserverUrl, config.homeserverUrl)) {
    redirectToSso(config, credentials.userId)
  } else restart()
}

/** The account leaves the page; the last one sends the page back to the start. */
function dropAccount(userId: string, reason: 'ended' | 'signed-out'): void {
  stops.delete(userId)
  apps.delete(userId)
  // Its end, if any, came before: the account may come back later
  leaving.delete(userId)
  setSessionState?.(
    state =>
      transition(state, { type: 'account-dropped', userId, reason }).state
  )
}

/**
 * Whether another account stays on the page. Read from `stops`, which is
 * current: the state of a render is late, and two accounts ending in one
 * flush would each look like one of two.
 */
function othersStay(userId: string): boolean {
  return [...stops.keys()].some(other => other !== userId)
}

/**
 * The browser closed the keys store under the client of this page: the page
 * reloads, after its call (D781). Used by: the event of the shared worker,
 * and the watch of the page where it runs the client itself.
 */
function onStoreClosed(): void {
  reloadForClosedStore(
    () => pageState,
    () => [...apps.values()].flatMap(app => app.calls.callControls ?? [])
  )
}

/** The session of an account ended, here or in another tab, or another owner took it. */
async function onSessionEvent(
  config: AppConfig,
  credentials: MatrixCredentials,
  reason: Exclude<SharedSessionEvent, 'started'>
): Promise<void> {
  // Nothing ended: the account stays, the page loads again (one window of
  // 10 minutes for both)
  if (reason === 'store-closed' || reason === 'sync-stopped') {
    onStoreClosed()
    return
  }
  const { userId, homeserverUrl } = credentials
  const ended = transition(pageState, {
    type: 'session-ended',
    reason,
    isLeaving: leaving.has(userId),
    isRunning: stops.has(userId)
  })
  await runEffects(config, credentials, ended.effects)
  if (reason === 'taken-over' || ended.effects.length === 0) return
  // Read after the forgetting: an account may have ended meanwhile
  const forgotten = transition(pageState, {
    type: 'account-forgotten',
    reason,
    othersStay: othersStay(userId),
    isEmbedded: isEmbedded(),
    isConfiguredServer: sameHomeserver(homeserverUrl, config.homeserverUrl),
    userId
  })
  await runEffects(config, credentials, forgotten.effects)
}

let isListeningToWorker = false
let isWatchingStore = false
/**
 * Where the page runs the client itself (no shared worker), it watches the
 * keys store as the worker does: one watch for the page, whose closure
 * reloads it.
 */
function watchPageStore(): void {
  if (isWatchingStore) return
  isWatchingStore = true
  watchKeysStore({
    indexedDB: window.indexedDB,
    storage: navigator.storage,
    diagnostics: { report: reportDiagnostic },
    onClosed: onStoreClosed
  })
}
const workerAccounts = new Map<string, MatrixCredentials>()
/**
 * A change of account ends the call of the others (D571); an answered call of
 * the account opened stays.
 */
export function leaveCallsOfOthers(
  accounts: readonly {
    userId: string
    app: {
      calls: {
        callControls?: {
          currentRoomId: () => string | null
          leave: (input: 'pointer') => Promise<unknown>
        } | null
      }
    }
  }[],
  userId: string
): void {
  accounts.forEach(account => {
    const controls = account.app.calls.callControls
    if (account.userId !== userId && controls?.currentRoomId()) {
      void controls.leave('pointer')
    }
  })
}

// The accounts this page is starting
const starting = new Set<string>()

/**
 * An account started in another tab (the worker tells): this page runs it
 * too, in the background, so that it notifies, rings and shows in the
 * switcher. Not the one on screen, and not in Twake Space (one account).
 */
async function joinStartedElsewhere(
  config: AppConfig,
  userId: string
): Promise<void> {
  if (
    isEmbedded() ||
    stops.size === 0 ||
    stops.size >= MAX_ACCOUNTS ||
    stops.has(userId) ||
    starting.has(userId) ||
    leaving.has(userId)
  ) {
    return
  }
  const live = (await connectSharedSession()?.control.running())?.find(
    each => each.userId === userId
  )
  if (!live) return
  const before = [...workerAccounts.values()].filter(each =>
    stops.has(each.userId)
  )
  const account = await startAccount(config, live, before).catch(() => null)
  if (account === null || account === 'other-tab') return
  setSessionState?.(state => {
    const ready = readyState(state)
    if (!ready || ready.accounts.some(each => each.userId === userId)) {
      return state
    }
    return { ...ready, accounts: [...ready.accounts, account] }
  })
}

/**
 * Starts the session of an account and wires its app. `others` are the
 * accounts before it, to tell which one gets the services of the deployment.
 */
async function startAccount(
  config: AppConfig,
  credentials: MatrixCredentials,
  others: readonly AccountOf[]
): Promise<ReadyAccount | 'other-tab'> {
  starting.add(credentials.userId)
  try {
    return await startAccountNow(config, credentials, others)
  } finally {
    starting.delete(credentials.userId)
  }
}

async function startAccountNow(
  config: AppConfig,
  credentials: MatrixCredentials,
  others: readonly AccountOf[]
): Promise<ReadyAccount | 'other-tab'> {
  const steal = sessionStorage.getItem(TAKE_OVER_KEY) !== null
  const services = await discoverTwakeServices(
    credentials.homeserverUrl,
    credentials.userId
  )
  const shared = connectSharedSession()
  let matrix: MatrixServices
  let started = credentials
  if (shared) {
    started = await withTimeout(
      shared.control.start(credentials, {
        liveKitUrl: services.liveKitUrl,
        suggestionsUserId: services.suggestionsUserId,
        sideServiceUserId: services.sideServiceUserId,
        openRoomId: roomIdOfPath(window.location.pathname),
        ...(isEmbedded() && { waitMs: EMBED_LOCK_WAIT_MS })
      }),
      START_TIMEOUT_MS + (isEmbedded() ? EMBED_LOCK_WAIT_MS : 0),
      'chat_start_failed'
    )
    // The session another tab started, when one runs
    await storePersistentSession(sessionVault, started)
    // Its device, kept per account from now on (D373)
    saveDeviceId(localStorage, started)
    workerAccounts.set(started.userId, started)
    if (!isListeningToWorker) {
      isListeningToWorker = true
      probeWorkerOnShow(
        shared.control,
        () =>
          [...workerAccounts.values()].filter(
            each => stops.has(each.userId) && !leaving.has(each.userId)
          ),
        onStoreClosed
      )
      shared.control.subscribeEvents((userId, event) => {
        if (event === 'started') {
          void joinStartedElsewhere(config, userId)
          return
        }
        const account = workerAccounts.get(userId)
        if (account) void onSessionEvent(config, account, event)
      })
    }
    matrix = shared.servicesOf(started.userId)
  } else {
    const isOwner = await holdTabLock(credentials, steal)
    if (!isOwner) return 'other-tab'
    // The client of the page, loaded only where no shared worker runs it
    const { openDeviceSearchIndex, startMatrixServices } =
      await import('./matrixSession')
    matrix = await startMatrixServices(credentials, {
      openSearchIndex: key => openDeviceSearchIndex(credentials, key),
      openSsoFallback: openSsoFallbackWindow,
      liveKitUrl: services.liveKitUrl,
      suggestionsUserId: services.suggestionsUserId,
      sideServiceUserId: services.sideServiceUserId,
      openRoomId: roomIdOfPath(window.location.pathname)
    })
    matrix.session.subscribeEnd(event => {
      void onSessionEvent(config, credentials, event)
    })
    // ponytail: a stopped sync is not watched here (subscribeSyncStopped):
    // a page runs the client only without a shared worker. Wire it as the
    // worker does if reports show it.
    watchPageStore()
    saveDeviceId(localStorage, credentials)
  }
  // The configured homeserver is the one of the deployment: its services
  // serve its accounts; its workplace, the account of its SSO alone
  const isDeployment = sameHomeserver(
    started.homeserverUrl,
    config.homeserverUrl
  )
  const stored = (await readPersistentSessions(sessionVault)).accounts
  await twakeSsoAsked()
  const hasWorkplace = ownsWorkplace(config, started, others, [
    ...others,
    ...stored
  ])
  const localpart = localpartOf(started.userId)
  // One token of the stack for Drive, the scribe and Twake Mail
  const sso = hasWorkplace ? twakeSsoOf(config) : null
  const workplace =
    config.twakeDriveUrl && sso
      ? new WorkplaceStack(config.twakeDriveUrl, sso, localpart)
      : null
  // An OpenID token, not the access token: the side service is another service
  const sideServiceOpenId = new OpenIdFetch(() =>
    matrix.session.getOpenIdToken()
  )
  const { app, stop } = wireChatApp(config, started, matrix, services, {
    workplace,
    sso,
    sideServiceOpenId,
    isScribeOffered: await planAllowsScribe(
      { workplace, config, services },
      sideServiceOpenId
    ),
    isDeployment,
    // Of the browser: the other tabs' accounts run in the shared worker.
    // Its stop leaves the map before it runs (signOut, signOutAll)
    isLastAccount: async () => {
      const running = await connectSharedSession()?.control.running()
      if (!running) return stops.size === 0
      return !running.some(
        other =>
          other.userId !== started.userId &&
          sameHomeserver(other.homeserverUrl, config.homeserverUrl)
      )
    },
    leaveOtherCalls: async () => {
      for (const [userId, other] of apps) {
        const controls = other.calls.callControls
        if (userId !== started.userId && controls?.currentRoomId()) {
          await controls.leave('pointer')
        }
      }
    }
  })
  stops.set(started.userId, stop)
  apps.set(started.userId, app)
  return {
    app,
    userId: started.userId,
    homeserverUrl: started.homeserverUrl,
    accountKey: started.userId,
    platform: hasWorkplace ? platformOf(config, localpart) : null,
    isSupervised: started.isSupervised === true
  }
}

/**
 * The start of the only account failed: a dead worker is replaced and the
 * page reloads ('redirected'); otherwise the error goes on (D676).
 */
async function reloadOrThrow(
  credentials: MatrixCredentials,
  error: unknown
): Promise<'redirected'> {
  const control = connectSharedSession()?.control
  if (control && (await reloadIfStartFailed(control, credentials))) {
    return 'redirected'
  }
  throw error
}

/** A key that cannot be opened, or a store the server does not know. */
function isKeysLost(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.message === STORE_KEY_UNREADABLE ||
      error.message === DEVICE_KEYS_DIVERGED)
  )
}

/**
 * Starts an account; an old keys store moved to a new device (D218) signs
 * in again at once when it is the only account, without a prompt while the
 * SSO session lives. Null when the account could not start: it is dropped.
 */
async function startOwnedAccount(
  config: AppConfig,
  credentials: MatrixCredentials,
  others: readonly MatrixCredentials[],
  isOnly: boolean
): Promise<ReadyAccount | 'other-tab' | 'redirected' | null> {
  try {
    return await startAccount(config, credentials, others)
  } catch (error) {
    // Another build took the keys store (D124): the page reloads into it, as
    // on the `taken-over` event, and neither recovers nor forgets the account
    if (isKeysStoreTaken(error)) {
      reloadPage()
      return 'redirected'
    }
    const isRekey = error instanceof Error && error.message === REKEY_MESSAGE
    const isLost = isKeysLost(error)
    if (!isRekey && !isLost) {
      if (isOnly) return await reloadOrThrow(credentials, error)
      return null
    }
    // A key that cannot be opened, or a store the server does not know,
    // loses the keys of the device for good
    if (isLost) {
      const { abandonDevice } = await import('@/adapters/matrix/rekeyDevice')
      await abandonDevice(sessionVault, credentials)
    }
    // The old device is gone: a new one signs in (its id is forgotten),
    // with no end reason and no pause of the automatic sign-in
    await forgetAccount(credentials, false)
    if (!isOnly) return null
    signInAgain(config, credentials)
    return 'redirected'
  }
}

/** Starts the accounts in order; the active one goes on screen. */
async function startAccounts(
  config: AppConfig,
  accounts: readonly MatrixCredentials[],
  active: string | null
): Promise<SessionState> {
  // The platform bar needs the Twake SSO: asked beside the accounts, it
  // leaves the page once when the identity provider wants the user (D511)
  const leaveForTwakeSso = accounts.some(account =>
    sameHomeserver(account.homeserverUrl, config.homeserverUrl)
  )
    ? signInTwakeSso(config)
    : null
  const control = connectSharedSession()?.control
  if (control && (await reloadIfWorkerDead(control, accounts))) {
    return { status: 'loading', homeserverUrl: config.homeserverUrl }
  }
  let ready: ReadyAccount[] = []
  // An account that could not start: said like one the server signed out
  let failed: string | null = null
  for (const [index, credentials] of accounts.entries()) {
    const result = await startOwnedAccount(
      config,
      credentials,
      accounts.slice(0, index),
      accounts.length === 1
    )
    if (result === 'other-tab') return { status: 'other-tab' }
    if (result === 'redirected') {
      return { status: 'loading', homeserverUrl: config.homeserverUrl }
    }
    if (result) ready.push(result)
    else failed = credentials.userId
  }
  sessionStorage.removeItem(TAKE_OVER_KEY)
  markOnce(START_MARKS.accountsStarted)
  if (await leaveForTwakeSso?.()) {
    return { status: 'loading', homeserverUrl: config.homeserverUrl }
  }
  markOnce(START_MARKS.sessionReady)
  // One that ended while the others started is gone from `stops` already
  ready = ready.filter(account => stops.has(account.userId))
  const [first] = ready
  if (!first) return { status: 'signed-out', error: null }
  return {
    status: 'ready',
    accounts: ready,
    activeUserId: ready.some(account => account.userId === active)
      ? (active ?? first.userId)
      : first.userId,
    endedUserId: failed
  }
}

/** The SSO of the configured homeserver, back on `redirect`. */
function ssoLoginUrl(config: AppConfig): (redirect: string) => string {
  return redirect =>
    buildSsoLoginUrl(config.homeserverUrl, redirect, config.ssoIdpId)
}

/**
 * Leaves for the SSO; `userId` names the account to sign in again. The
 * automatic redirect `replace`s its entry of the history, so that Back does
 * not land on a page that redirects again.
 */
function redirectToSso(
  config: AppConfig,
  userId?: string,
  replace = false
): void {
  sessionStorage.setItem(
    RETURN_TO_KEY,
    window.location.pathname === CALLBACK_PATH
      ? '/'
      : window.location.pathname + window.location.search
  )
  if (userId) sessionStorage.setItem(SIGN_IN_USER_KEY, userId)
  else sessionStorage.removeItem(SIGN_IN_USER_KEY)
  const url = ssoLoginUrl(config)(
    `${window.location.origin}${CALLBACK_PATH}?state=${newSsoState(sessionStorage)}`
  )
  if (replace) replacePage(url)
  else assignPage(url)
}

function signedOutWith(error: unknown): SessionState {
  const retryAfter = readRetryAfterSeconds(error)
  if (retryAfter !== null) {
    return { status: 'signed-out', error: `rate-limited:${String(retryAfter)}` }
  }
  return {
    status: 'signed-out',
    error: error instanceof Error ? error.message : String(error)
  }
}

/**
 * Exchanges the `loginToken` of an SSO callback of the configured homeserver
 * for its session, then starts it with the other accounts of the browser.
 */
async function signInWith(
  config: AppConfig,
  callback: URL,
  userId: string | null
): Promise<SessionState> {
  const loginToken = readLoginToken(callback)
  if (!loginToken) return { status: 'signed-out', error: null }
  try {
    const credentials = await loginWithToken(config.homeserverUrl, loginToken, {
      deviceId: readDeviceId(localStorage, {
        homeserverUrl: config.homeserverUrl,
        userId
      }),
      deviceName: deviceDisplayName(navigator.userAgent)
    })
    saveDeviceId(localStorage, credentials)
    await storePersistentSession(sessionVault, credentials)
    if (isEmbedded()) return await startAccounts(config, [credentials], null)
    const { accounts } = await readPersistentSessions(sessionVault)
    const others = await validOthers(accounts, credentials.userId)
    return await startAccounts(
      config,
      [...others, credentials],
      credentials.userId
    )
  } catch (error) {
    return signedOutWith(error)
  }
}

/** The other sessions of the browser still valid: the others are forgotten. */
async function validOthers(
  accounts: readonly MatrixCredentials[],
  except: string
): Promise<MatrixCredentials[]> {
  const shared = connectSharedSession()
  const running = (shared ? await runningWithin(shared.control) : null) ?? []
  const others = accounts.filter(account => account.userId !== except)
  // At once: each account would add a round trip before anything starts
  const checked = await Promise.all(
    others.map(async account => {
      const live = running.find(other => other.userId === account.userId)
      if (live) return live
      return (await isSessionValid(account)) ? account : null
    })
  )
  // One after the other: each rewrites the list of accounts in the vault
  for (const [index, account] of others.entries()) {
    if (checked[index]) continue
    await forgetPersistentSession(sessionVault, account.userId)
  }
  return checked.filter(account => account !== null)
}

// One bootstrap per page: the login token can be used once, and React
// StrictMode runs effects twice in development
let bootstrapPromise: Promise<SessionState> | null = null

function bootstrap(config: AppConfig): Promise<SessionState> {
  bootstrapPromise ??= (async (): Promise<SessionState> => {
    const url = new URL(window.location.href)
    // Back from the Twake SSO: its tokens, then the Matrix session of the
    // tab as on a reload
    await completeTwakeSso(config, url)
    if (url.pathname === CALLBACK_PATH) {
      const returnTo = toLocalPath(sessionStorage.getItem(RETURN_TO_KEY))
      window.history.replaceState(null, '', returnTo)
      const userId = sessionStorage.getItem(SIGN_IN_USER_KEY)
      sessionStorage.removeItem(SIGN_IN_USER_KEY)
      // A link this tab did not ask for would sign it into another account
      if (!takeSsoState(sessionStorage, url.searchParams.get('state'))) {
        return { status: 'signed-out', error: 'sign-in-rejected' }
      }
      return signInWith(config, url, userId)
    }
    // The sessions of this browser, without signing in again; another tab's
    // running in the shared worker join as they are (D19)
    const stored = await readPersistentSessions(
      sessionVault,
      config.homeserverUrl
    )
    // In Twake Space, the account of the configured homeserver alone (D373)
    const candidates = isEmbedded()
      ? pickEmbeddedAccount(
          stored.accounts,
          stored.active,
          config.homeserverUrl
        )
      : stored.accounts
    const valid = await validOthers(candidates, '')
    // A notification opened with the tabs closed names its account (D373)
    const named = url.searchParams.get('account')
    if (named !== null) {
      url.searchParams.delete('account')
      window.history.replaceState(null, '', url.pathname + url.search)
    }
    if (valid.length > 0) {
      return startAccounts(config, valid, named ?? stored.active)
    }
    // The account the page signs back in, when its device is known
    const lastUserId =
      candidates.find(account =>
        sameHomeserver(account.homeserverUrl, config.homeserverUrl)
      )?.userId ?? null
    const empty = transition(pageState, {
      type: 'bootstrap-empty',
      isEmbedded: isEmbedded(),
      hasSessionEndedFlag: sessionStorage.getItem(SESSION_ENDED_KEY) !== null,
      hasNoAutoSignInFlag: sessionStorage.getItem(NO_AUTO_SIGN_IN_KEY) !== null,
      hasDevice:
        readDeviceId(localStorage, {
          homeserverUrl: config.homeserverUrl,
          userId: lastUserId
        }) !== null,
      lastUserId,
      homeserverUrl: config.homeserverUrl
    })
    await runEffects(config, { homeserverUrl: '', userId: '' }, empty.effects)
    if (empty.effects.some(effect => effect.kind === 'silent-sign-in')) {
      const callback = await signInSilently(ssoLoginUrl(config)).catch(
        () => null
      )
      if (callback) return signInWith(config, callback, lastUserId)
      // No answer: a page waits for the user in the hidden frame, the portal
      // or one of Synapse, which no frame may show. Twake Space is not asked
      // to sign in again: it did before framing Chat, and the page would come
      // back to the same wait. The sign-in button opens a popup.
      return { status: 'signed-out', error: null }
    }
    return empty.state
  })()
  return bootstrapPromise
}

/**
 * A new account joins the page: its session is kept, started and put on
 * screen. An account already there is refused, and the device the sign-in
 * just made is signed out again.
 */
async function addAccount(
  config: AppConfig,
  credentials: MatrixCredentials,
  current: readonly ReadyAccount[]
): Promise<ReadyAccount> {
  const refuse = async (reason: string): Promise<never> => {
    await signOutCredentials(credentials).catch(() => undefined)
    throw new Error(reason)
  }
  if (current.some(account => account.userId === credentials.userId)) {
    return refuse('account_already_added')
  }
  // The server answers the user id: one of another server is refused (the
  // deployment is trusted, and its server name may serve no well-known)
  if (
    !sameHomeserver(credentials.homeserverUrl, config.homeserverUrl) &&
    !(await servesUser(credentials.homeserverUrl, credentials.userId))
  ) {
    return refuse('account_mismatch')
  }
  const { accounts: stored } = await readPersistentSessions(sessionVault)
  if (
    stored.filter(account => account.userId !== credentials.userId).length >=
    MAX_ACCOUNTS
  ) {
    return refuse('too_many_accounts')
  }
  // Running in another tab: this tab joins that session, and the device of
  // this sign-in goes (one device per account in the browser)
  const shared = connectSharedSession()
  // A start in flight in another tab takes up to START_TIMEOUT_MS: wait for it
  const running = shared
    ? await runningWithin(shared.control, START_TIMEOUT_MS)
    : []
  // Silent worker: the new account must not go on
  if (!running) return refuse('chat_start_failed')
  const live = running.find(other => other.userId === credentials.userId)
  if (live) {
    await signOutCredentials(credentials).catch(() => undefined)
    if (live.homeserverUrl !== credentials.homeserverUrl) {
      throw new Error('account_mismatch')
    }
    const joined = await startAccount(config, live, current)
    if (joined === 'other-tab') throw new Error('keys_store_unavailable')
    await saveActiveSession(sessionVault, joined.userId)
    return joined
  }
  // Kept only once started: an account that cannot start leaves no
  // session, and its new device goes
  let started: ReadyAccount | 'other-tab'
  try {
    started = await startAccount(config, credentials, current)
  } catch (error) {
    await signOutCredentials(credentials).catch(() => undefined)
    throw error
  }
  if (started === 'other-tab') {
    await signOutCredentials(credentials).catch(() => undefined)
    throw new Error('keys_store_unavailable')
  }
  await storePersistentSession(sessionVault, credentials)
  await saveActiveSession(sessionVault, started.userId)
  return started
}

/**
 * Starts a bot account of the user with the credentials of its SUPERVISION
 * device (D946), as `signInWith` starts a signed-in account: its session
 * kept, then started (which keeps its device id), without a login. The
 * session is forgotten again when it cannot start.
 */
async function addSupervisedAccount(
  config: AppConfig,
  fields: Omit<MatrixCredentials, 'isSupervised'>,
  current: readonly ReadyAccount[]
): Promise<ReadyAccount> {
  const credentials: MatrixCredentials = { ...fields, isSupervised: true }
  await storePersistentSession(sessionVault, credentials)
  try {
    const started = await startAccount(config, credentials, current)
    if (started !== 'other-tab') return started
    throw new Error('keys_store_unavailable')
  } catch (error) {
    await forgetPersistentSession(sessionVault, credentials.userId)
    throw error
  }
}

/**
 * Asks the browser to keep the storage of the app (session, encryption keys,
 * search index) when the disk runs short: without it a browser may wipe
 * every IndexedDB of the origin under a running session, and every send then
 * fails (chat-ng, 2026-11-21). The answer is not read: the app works the
 * same either way. Firefox asks the user; Chromium decides alone.
 *
 * Used by: SessionProvider, once an account is signed in.
 */
function keepStorage(): void {
  // No storage API outside a secure context, no `persist` in old browsers
  const storage = navigator.storage as Partial<StorageManager> | undefined
  void storage?.persist?.().catch(() => undefined)
}

export function SessionProvider({
  config,
  children
}: {
  config: AppConfig
  children: ReactNode
}): ReactElement {
  const [state, setState] = useState<SessionState>({
    status: 'loading',
    homeserverUrl: config.homeserverUrl
  })

  pageState = state
  useEffect(() => {
    setSessionState = setState
    let isCurrent = true
    void bootstrap(config)
      // Said on the sign-in screen: never an endless splash (issue #1210)
      .catch((): SessionState => ({
        status: 'signed-out',
        error: 'chat_start_failed'
      }))
      .then(next => {
        if (isCurrent) setState(next)
        return next
      })
    return () => {
      isCurrent = false
    }
  }, [config])

  // An Effect, since it talks to the browser, keyed on a boolean so that it
  // runs when the page becomes signed in and not again per account
  const isSignedIn = state.status === 'ready'
  useEffect(() => {
    if (isSignedIn) keepStorage()
  }, [isSignedIn])

  const api = useMemo((): SessionApi => {
    const ready = readyState(state)
    const accounts = ready?.accounts ?? []
    const join = (account: ReadyAccount, isActive = true): void => {
      setState(current => {
        const now = readyState(current)
        if (!now) return current
        return {
          ...now,
          accounts: [...now.accounts, account],
          activeUserId: isActive ? account.userId : now.activeUserId
        }
      })
    }
    const checkRoom = (user: string | null): void => {
      if (accounts.length >= MAX_ACCOUNTS) throw new Error('too_many_accounts')
      if (accounts.some(account => account.userId === user)) {
        throw new Error('account_already_added')
      }
    }
    // The device of an account signed in before, when the user named it
    const loginOptions = (
      homeserverUrl: string,
      user: string | null
    ): { deviceId: string | null; deviceName: string } => ({
      deviceId: user?.startsWith('@')
        ? readDeviceId(localStorage, { homeserverUrl, userId: user })
        : null,
      deviceName: deviceDisplayName(navigator.userAgent)
    })
    // The last account left: the page goes back to the start
    const signedOutLast = (who: AccountOf): Promise<void> =>
      runEffects(
        config,
        who,
        transition(state, {
          type: 'user-signed-out',
          isLast: true,
          isEmbedded: isEmbedded()
        }).effects
      )
    return {
      state,
      signIn: () => {
        sessionStorage.removeItem(NO_AUTO_SIGN_IN_KEY)
        if (!isEmbedded()) {
          redirectToSso(config)
          return
        }
        // In Twake Space: a popup, opened from the click (D39)
        signInWithPopup(ssoLoginUrl(config))
          .then(callback => {
            setState({ status: 'loading', homeserverUrl: config.homeserverUrl })
            return signInWith(config, callback, null)
          })
          .catch(signedOutWith)
          .then(setState)
          .catch(() => undefined)
      },
      takeOver: () => {
        sessionStorage.setItem(TAKE_OVER_KEY, '1')
        window.location.reload()
      },
      signOut: async () => {
        const active = accounts.find(
          account => account.userId === ready?.activeUserId
        )
        if (!active) return
        await endAccount(active)
        if (accounts.length > 1) {
          // The next account starts at the room list
          window.history.replaceState(null, '', '/')
          dropAccount(active.userId, 'signed-out')
          const next = accounts.find(
            account => account.userId !== active.userId
          )
          if (next) await saveActiveSession(sessionVault, next.userId)
          return
        }
        await signedOutLast(active)
      },
      signOutAll: async () => {
        for (const account of accounts) {
          await endAccount(account)
        }
        await signedOutLast({ homeserverUrl: '', userId: '' })
      },
      switchAccount: (userId, path = '/') => {
        if (!accounts.some(account => account.userId === userId)) return
        leaveCallsOfOthers(accounts, userId)
        void saveActiveSession(sessionVault, userId)
        // The router of the account starts there
        window.history.pushState(null, '', path)
        setState(current => {
          const now = readyState(current)
          return now
            ? { ...now, activeUserId: userId, endedUserId: null }
            : current
        })
      },
      dismissEnded: () => {
        setState(current => {
          const now = readyState(current)
          return now ? { ...now, endedUserId: null } : current
        })
      },
      discoverLogin: async input => {
        if (accounts.length >= MAX_ACCOUNTS)
          throw new Error('too_many_accounts')
        return reportCspBlock(() => discoverLogin(input))
      },
      addAccountWithSso: async (choices, idpId) => {
        checkRoom(choices.user)
        // The popup opens at once, from the click; the page and its
        // accounts stay (the state of the popup is checked as D217 asks)
        const callback = await signInInPopup(ssoState =>
          buildSsoLoginUrl(
            choices.homeserverUrl,
            `${window.location.origin}${ADD_ACCOUNT_CALLBACK_PATH}?state=${ssoState}`,
            idpId ?? undefined
          )
        )
        const loginToken = readLoginToken(callback)
        if (!loginToken) throw new Error('sign-in-rejected')
        // The state of the popup went to that server, which may have sent
        // it on to the SSO of the deployment or of another account here: a
        // token one of those servers issued is that account's, never handed
        // to the new server (#1447)
        await refuseForeignLoginToken({
          loginToken,
          homeserverUrl: choices.homeserverUrl,
          knownHomeserverUrls: [
            config.homeserverUrl,
            ...accounts.map(account => account.homeserverUrl)
          ],
          claim: claimLoginToken,
          signOut: signOutCredentials
        })
        const credentials = await loginWithToken(
          choices.homeserverUrl,
          loginToken,
          loginOptions(choices.homeserverUrl, choices.user)
        )
        join(await addAccount(config, credentials, accounts))
      },
      addAccountWithPassword: async (choices, user, password) => {
        checkRoom(choices.user)
        if (accounts.some(account => account.userId === user)) {
          throw new Error('account_already_added')
        }
        const credentials = await loginWithPassword(
          choices.homeserverUrl,
          user,
          password,
          loginOptions(choices.homeserverUrl, user)
        )
        join(await addAccount(config, credentials, accounts))
      },
      addSupervisedAccount: async credentials => {
        checkRoom(credentials.userId)
        const added = await addSupervisedAccount(config, credentials, accounts)
        join(added, false)
        return added
      },
      removeSupervisedAccount: async userId => {
        const bot = accounts.find(account => account.userId === userId)
        if (!bot?.isSupervised) return
        await endAccount(bot)
        dropAccount(userId, 'signed-out')
      },
      signInTwakeSso: async () => {
        await twakeSsoOf(config)?.startLoginInPopup()
      }
    }
  }, [state, config])

  return (
    <SessionContext.Provider value={api}>{children}</SessionContext.Provider>
  )
}

export function useSession(): SessionApi {
  const api = useContext(SessionContext)
  if (!api) throw new Error('useSession needs a SessionProvider')
  return api
}
