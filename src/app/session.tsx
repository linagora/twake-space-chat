import {
  startTransition,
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
import { expected } from '@/domain/expected'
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
  INTENTS_PATH,
  isEmbedded,
  signInInPopup,
  signInSilently,
  signInWithPopup
} from './embedSignIn'
import { reportDiagnostic } from './errorReporting'
import { sendHeld } from './heldActions'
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
  type EndReason,
  type ReadyAccount,
  type SessionEffect,
  type SessionFlag,
  type SessionState
} from './sessionMachine'
import { vaultOf } from './sessionVault'
import { connectSharedSession } from './sharedSession'
import { openSsoFallbackWindow } from './ssoFallbackWindow'
import { newSsoState, takeSsoState } from './ssoState'
import { markOnce, START_MARKS } from './startMarks'
import { reloadForClosedStore } from './storeClosedReload'
import { holdStoreLock } from './storeLock'
import {
  isHosted,
  isTeamsTab,
  isTeamsWindowClosed,
  pairWithTeams,
  signInWithTeams,
  unpairFromTeams
} from './teamsTab'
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
const NO_AUTO_SIGN_IN_KEY = STORAGE_KEYS.noAutoSignIn
export const CALLBACK_PATH = '/callback'
const ADD_ACCOUNT_CALLBACK_PATH = '/accounts/callback'
const SESSION_ENDED_KEY = STORAGE_KEYS.sessionEnded
const SIGN_IN_USER_KEY = STORAGE_KEYS.signInUser

type AccountOf = Pick<
  MatrixCredentials,
  'homeserverUrl' | 'userId' | 'isSupervised'
>

export { MAX_ACCOUNTS }

export type { ReadyAccount } from './sessionMachine'

export interface SessionApi {
  state: SessionState
  signIn: () => void
  signOut: () => Promise<void>
  signOutAll: () => Promise<void>
  takeOver: () => void
  switchAccount: (userId: string, path?: string) => void
  dismissEnded: () => void
  discoverLogin: (input: string) => Promise<LoginChoices>
  addAccountWithSso: (
    choices: LoginChoices,
    idpId: string | null
  ) => Promise<void>
  addAccountWithPassword: (
    choices: LoginChoices,
    user: string,
    password: string
  ) => Promise<void>
  addSupervisedAccount: (
    credentials: Omit<MatrixCredentials, 'isSupervised'>
  ) => Promise<ReadyAccount>
  removeSupervisedAccount: (userId: string) => Promise<void>
  signInTwakeSso: () => Promise<void>
}

const stops = new Map<string, () => Promise<void>>()
const apps = new Map<string, ChatApp>()
const leaving = new Set<string>()
let setSessionState:
  ((update: (state: SessionState) => SessionState) => void) | null = null
let pageState: SessionState = { status: 'loading', homeserverUrl: '' }

const TAKE_OVER_KEY = STORAGE_KEYS.takeOver

const EMBED_LOCK_WAIT_MS = 5_000

async function holdTabLock(
  credentials: MatrixCredentials,
  steal: boolean
): Promise<boolean> {
  if (!('locks' in navigator)) return true
  const lock = await holdStoreLock(
    credentials,
    steal
      ? { steal: true }
      : isHosted()
        ? { signal: AbortSignal.timeout(EMBED_LOCK_WAIT_MS) }
        : { ifAvailable: true },
    () => {
      window.location.reload()
    }
  )
  return lock !== null
}

function restart(): void {
  if (isEmbedded()) window.location.reload()
  else window.location.assign('/')
}

// The identity that decides the ownership must not depend on when the sign-in answers.
// Only /intents waits: the other routes keep the 3 s race of signInTwakeSso.
async function settleIntentSignIn(config: AppConfig): Promise<void> {
  if (window.location.pathname !== INTENTS_PATH) return
  await twakeSsoOf(config)?.silentLoginPending()
}

function ownsWorkplace(
  config: AppConfig,
  credentials: MatrixCredentials,
  before: readonly AccountOf[],
  anywhere: readonly AccountOf[]
): boolean {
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

// The rows are drawn while the page has nothing to do but wait: once the worker
// is asked for the account, or on a slow network after this delay. Drawn before,
// they would hold that request back, and the live list with it.
const LAST_ROOMS_DELAY_MS = 120
const lastRoomsDrawing: { draw: (() => void) | null } = { draw: null }

function drawLastRoomsSoon(draw: () => void): void {
  const once = (): void => {
    if (lastRoomsDrawing.draw !== once) return
    lastRoomsDrawing.draw = null
    draw()
  }
  lastRoomsDrawing.draw = once
  setTimeout(once, LAST_ROOMS_DELAY_MS)
}

function showLastRooms(
  accounts: readonly AccountOf[],
  active: string | null
): void {
  const shown = isEmbedded()
    ? undefined
    : (accounts.find(({ userId }) => userId === active) ?? accounts[0])
  startTransition(() => {
    setSessionState?.(state =>
      state.status !== 'loading' || state.lastRoomsOf?.userId === shown?.userId
        ? state
        : {
            ...state,
            lastRoomsOf: shown && {
              userId: shown.userId,
              homeserverUrl: shown.homeserverUrl
            }
          }
    )
  })
}

function forgetLastRooms(userId: string): void {
  clearRoomListCache(localStorage, userId)
  setSessionState?.(state =>
    state.status === 'loading' && state.lastRoomsOf?.userId === userId
      ? { ...state, lastRoomsOf: undefined }
      : state
  )
}

async function forgetAccount(
  config: AppConfig,
  credentials: AccountOf,
  keepDevice: boolean
): Promise<void> {
  await forgetPersistentSession(vaultOf(config), credentials.userId)
  if (!keepDevice) forgetDeviceId(localStorage, credentials)
  forgetLastRooms(credentials.userId)
  clearContactNamesCache(localStorage, credentials.userId)
  // The end of an account never waits for the notification service
  void unpairFromTeams(config, credentials.userId)
  clearDrafts(sessionStorage, credentials.userId)
  await clearThumbnailCache(credentials.userId)
}

async function endAccount(
  config: AppConfig,
  account: AccountOf
): Promise<void> {
  await sendHeld()
  leaving.add(account.userId)
  const stop = stops.get(account.userId)
  stops.delete(account.userId)
  apps.delete(account.userId)
  try {
    await stop?.()
  } catch {
    // The session ends here whatever the server says
  }
  await forgetAccount(config, account, false)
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
        break
      case 'forget-account':
        await forgetAccount(config, credentials, effect.keepDevice)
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

function signInAgain(config: AppConfig, credentials: MatrixCredentials): void {
  if (isHosted()) window.location.reload()
  else if (sameHomeserver(credentials.homeserverUrl, config.homeserverUrl)) {
    redirectToSso(config, credentials.userId)
  } else restart()
}

function dropAccount(userId: string, reason: 'ended' | 'signed-out'): void {
  stops.delete(userId)
  apps.delete(userId)
  leaving.delete(userId)
  setSessionState?.(
    state =>
      transition(state, { type: 'account-dropped', userId, reason }).state
  )
}

function othersStay(userId: string): boolean {
  return [...stops.keys()].some(other => other !== userId)
}

function onStoreClosed(): void {
  reloadForClosedStore(
    () => pageState,
    () => [...apps.values()].flatMap(app => app.calls.callControls ?? [])
  )
}

type AccountEnd = Exclude<EndReason, 'taken-over'>

// An end is told once: the one of an account still starting waits for its stop.
const endedWhileStarting = new Map<string, AccountEnd>()

async function onSessionEvent(
  config: AppConfig,
  credentials: MatrixCredentials,
  reason: Exclude<SharedSessionEvent, 'started'>,
  hasPeers = false
): Promise<void> {
  if (reason === 'store-closed' || reason === 'sync-stopped') {
    onStoreClosed()
    return
  }
  const { userId, homeserverUrl } = credentials
  if (reason !== 'taken-over' && starting.has(userId) && !stops.has(userId)) {
    endedWhileStarting.set(userId, reason)
    return
  }
  const ended = transition(pageState, {
    type: 'session-ended',
    reason,
    isLeaving: leaving.has(userId),
    isRunning: stops.has(userId)
  })
  await runEffects(config, credentials, ended.effects)
  if (reason === 'taken-over' || ended.effects.length === 0) return
  const forgotten = transition(pageState, {
    type: 'account-forgotten',
    reason,
    othersStay: hasPeers || othersStay(userId),
    isEmbedded: isHosted(),
    isConfiguredServer: sameHomeserver(homeserverUrl, config.homeserverUrl),
    isSupervised: credentials.isSupervised === true,
    userId
  })
  await runEffects(config, credentials, forgotten.effects)
}

let isListeningToWorker = false
let isWatchingStore = false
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

const starting = new Set<string>()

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
  if (account === null || typeof account === 'string') return
  setSessionState?.(state => {
    const ready = readyState(state)
    if (!ready || ready.accounts.some(each => each.userId === userId)) {
      return state
    }
    return { ...ready, accounts: [...ready.accounts, account] }
  })
}

type NotStarted = 'other-tab' | 'ended' | 'signed-out'

// `hasPeers`: at boot, the accounts not started yet stay too.
async function startAccount(
  config: AppConfig,
  credentials: MatrixCredentials,
  others: readonly AccountOf[],
  hasPeers = false
): Promise<ReadyAccount | NotStarted> {
  const { userId } = credentials
  starting.add(userId)
  try {
    const started = await startAccountNow(config, credentials, others)
    const reason = endedWhileStarting.get(userId)
    if (!reason) return started
    await onSessionEvent(config, credentials, reason, hasPeers)
    return reason === 'signed-out' ? 'signed-out' : 'ended'
  } finally {
    starting.delete(userId)
    endedWhileStarting.delete(userId)
  }
}

function startFailure(result: NotStarted): string {
  return result === 'other-tab' ? 'keys_store_unavailable' : 'chat_start_failed'
}

type SharedWorker = NonNullable<ReturnType<typeof connectSharedSession>>

// Registered before the worker starts the account: a `taken-over` sent
// while it starts would otherwise be lost.
async function startInWorker(
  shared: SharedWorker,
  config: AppConfig,
  credentials: MatrixCredentials,
  services: Awaited<ReturnType<typeof discoverTwakeServices>>
): Promise<MatrixCredentials> {
  listenToWorker(shared, config)
  workerAccounts.set(credentials.userId, credentials)
  try {
    const started = shared.control.start(credentials, {
      liveKitUrl: services.liveKitUrl,
      suggestionsUserId: services.suggestionsUserId,
      sideServiceUserId: services.sideServiceUserId,
      openRoomId: roomIdOfPath(window.location.pathname),
      ...(isHosted() && { waitMs: EMBED_LOCK_WAIT_MS })
    })
    lastRoomsDrawing.draw?.()
    return await withTimeout(
      started,
      START_TIMEOUT_MS + (isHosted() ? EMBED_LOCK_WAIT_MS : 0),
      'chat_start_failed'
    )
  } catch (error) {
    workerAccounts.delete(credentials.userId)
    throw error
  }
}

function listenToWorker(shared: SharedWorker, config: AppConfig): void {
  if (isListeningToWorker) return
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
      // It may be the account of another tenant, in the tab of this one
      if (!config.teamsTenant) void joinStartedElsewhere(config, userId)
      return
    }
    const account = workerAccounts.get(userId)
    if (account) void onSessionEvent(config, account, event)
  })
}

const discovering = new Map<string, ReturnType<typeof discoverTwakeServices>>()

function discoverEarly({ homeserverUrl, userId }: MatrixCredentials): void {
  discovering.set(userId, discoverTwakeServices(homeserverUrl, userId))
}

function takeServices({
  homeserverUrl,
  userId
}: MatrixCredentials): ReturnType<typeof discoverTwakeServices> {
  const early = discovering.get(userId)
  discovering.delete(userId)
  return early ?? discoverTwakeServices(homeserverUrl, userId)
}

async function startAccountNow(
  config: AppConfig,
  credentials: MatrixCredentials,
  others: readonly AccountOf[]
): Promise<ReadyAccount | 'other-tab'> {
  const steal = sessionStorage.getItem(TAKE_OVER_KEY) !== null
  const services = await takeServices(credentials)
  const shared = connectSharedSession()
  let matrix: MatrixServices
  let started = credentials
  if (shared) {
    started = await startInWorker(shared, config, credentials, services)
    await storePersistentSession(vaultOf(config), started)
    saveDeviceId(localStorage, started)
    workerAccounts.set(started.userId, started)
    matrix = shared.servicesOf(started.userId)
  } else {
    const isOwner = await holdTabLock(credentials, steal)
    if (!isOwner) return 'other-tab'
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
    watchPageStore()
    saveDeviceId(localStorage, credentials)
  }
  const isDeployment = sameHomeserver(
    started.homeserverUrl,
    config.homeserverUrl
  )
  const stored = (await readPersistentSessions(vaultOf(config))).accounts
  await twakeSsoAsked()
  await settleIntentSignIn(config)
  const hasWorkplace = ownsWorkplace(config, started, others, [
    ...others,
    ...stored
  ])
  const localpart = localpartOf(started.userId)
  const sso = hasWorkplace ? twakeSsoOf(config) : null
  const workplace =
    config.twakeDriveUrl && sso
      ? new WorkplaceStack(
          config.twakeDriveUrl,
          sso,
          localpart,
          isTeamsTab() ? sso.startLoginInPopup : undefined
        )
      : null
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
  if (isDeployment) void pairWithTeams(config, started, matrix)
  return {
    app,
    userId: started.userId,
    homeserverUrl: started.homeserverUrl,
    accountKey: started.userId,
    platform: hasWorkplace ? platformOf(config, localpart) : null,
    isSupervised: started.isSupervised === true
  }
}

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

function isKeysLost(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.message === STORE_KEY_UNREADABLE ||
      error.message === DEVICE_KEYS_DIVERGED)
  )
}

function endsBoot(result: ReadyAccount | NotStarted, isOnly: boolean): boolean {
  return isOnly && (result === 'ended' || result === 'signed-out')
}

async function startOwnedAccount(
  config: AppConfig,
  credentials: MatrixCredentials,
  others: readonly MatrixCredentials[],
  isOnly: boolean
): Promise<ReadyAccount | NotStarted | 'redirected' | null> {
  try {
    const started = await startAccount(config, credentials, others, !isOnly)
    // The end of an only account has navigated: the boot must not do it again.
    return endsBoot(started, isOnly) ? 'redirected' : started
  } catch (error) {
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
    if (isLost) {
      const { abandonDevice } = await import('@/adapters/matrix/rekeyDevice')
      await abandonDevice(vaultOf(config), credentials)
    }
    await forgetAccount(config, credentials, false)
    if (!isOnly) return null
    signInAgain(config, credentials)
    return 'redirected'
  }
}

async function startAccounts(
  config: AppConfig,
  accounts: readonly MatrixCredentials[],
  active: string | null
): Promise<SessionState> {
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
    if (result && typeof result === 'object') ready.push(result)
    else if (result !== 'signed-out') failed = credentials.userId
  }
  sessionStorage.removeItem(TAKE_OVER_KEY)
  markOnce(START_MARKS.accountsStarted)
  if (await leaveForTwakeSso?.()) {
    return { status: 'loading', homeserverUrl: config.homeserverUrl }
  }
  markOnce(START_MARKS.sessionReady)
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

function ssoLoginUrl(config: AppConfig): (redirect: string) => string {
  return redirect =>
    buildSsoLoginUrl(config.homeserverUrl, redirect, config.ssoIdpId)
}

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
  if (isTeamsWindowClosed(error)) return { status: 'signed-out', error: null }
  const retryAfter = readRetryAfterSeconds(error)
  if (retryAfter !== null) {
    return { status: 'signed-out', error: `rate-limited:${String(retryAfter)}` }
  }
  return {
    status: 'signed-out',
    error: error instanceof Error ? error.message : String(error)
  }
}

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
    await storePersistentSession(vaultOf(config), credentials)
    if (isEmbedded()) return await startAccounts(config, [credentials], null)
    const { accounts } = await readPersistentSessions(vaultOf(config))
    const others = await validOthers(config, accounts, credentials.userId)
    return await startAccounts(
      config,
      [...others, credentials],
      credentials.userId
    )
  } catch (error) {
    return signedOutWith(error)
  }
}

function prepareStart(account: MatrixCredentials): void {
  const shared = connectSharedSession()
  if (shared) void shared.control.prepare(account)
  else {
    void import('@/adapters/matrix/earlyAnswers')
      .then(module => {
        module.askEarly(account)
        return undefined
      })
      .catch(expected('the start loads the same chunk and says the error'))
  }
}

async function validOthers(
  config: AppConfig,
  accounts: readonly MatrixCredentials[],
  except: string
): Promise<MatrixCredentials[]> {
  const shared = connectSharedSession()
  const others = accounts.filter(account => account.userId !== except)
  // Asked before the worker says what it runs: a cold worker takes longer to
  // answer than the server. What an account already running gets is not read.
  const running = shared ? runningWithin(shared.control) : null
  const checked = await Promise.all(
    others.map(async account => {
      const isValid = isSessionValid(account)
      discoverEarly(account)
      prepareStart(account)
      const live = (await running)?.find(
        other => other.userId === account.userId
      )
      if (live) return live
      return (await isValid) ? account : null
    })
  )
  for (const [index, account] of others.entries()) {
    if (checked[index]) continue
    discovering.delete(account.userId)
    forgetLastRooms(account.userId)
    await forgetPersistentSession(vaultOf(config), account.userId)
  }
  return checked.filter(account => account !== null)
}

// The intent needs the stack session as soon as Matrix is up: start it now, the first stack request shares it.
function startIntentSignIn(config: AppConfig, url: URL): void {
  if (url.pathname !== INTENTS_PATH || !config.twakeDriveUrl) return
  twakeSsoOf(config)
    ?.startLoginSilently()
    .catch(expected('the first stack request signs in again and reports it'))
}

let bootstrapPromise: Promise<SessionState> | null = null

function bootstrap(config: AppConfig): Promise<SessionState> {
  bootstrapPromise ??= (async (): Promise<SessionState> => {
    const url = new URL(window.location.href)
    startIntentSignIn(config, url)
    await completeTwakeSso(config, url)
    if (url.pathname === CALLBACK_PATH) {
      const returnTo = toLocalPath(sessionStorage.getItem(RETURN_TO_KEY))
      window.history.replaceState(null, '', returnTo)
      const userId = sessionStorage.getItem(SIGN_IN_USER_KEY)
      sessionStorage.removeItem(SIGN_IN_USER_KEY)
      if (!takeSsoState(sessionStorage, url.searchParams.get('state'))) {
        return { status: 'signed-out', error: 'sign-in-rejected' }
      }
      return signInWith(config, url, userId)
    }
    const stored = await readPersistentSessions(
      vaultOf(config),
      config.homeserverUrl
    )
    const candidates = isEmbedded()
      ? pickEmbeddedAccount(
          stored.accounts,
          stored.active,
          config.homeserverUrl
        )
      : stored.accounts
    const named = url.searchParams.get('account')
    if (named !== null) {
      url.searchParams.delete('account')
      window.history.replaceState(null, '', url.pathname + url.search)
    }
    const active = named ?? stored.active
    drawLastRoomsSoon(() => {
      showLastRooms(candidates, active)
    })
    const valid = await validOthers(config, candidates, '')
    if (valid.length < candidates.length) {
      drawLastRoomsSoon(() => {
        showLastRooms(valid, active)
      })
    }
    if (valid.length > 0) {
      return startAccounts(config, valid, active)
    }
    const lastUserId =
      candidates.find(account =>
        sameHomeserver(account.homeserverUrl, config.homeserverUrl)
      )?.userId ?? null
    const empty = transition(pageState, {
      type: 'bootstrap-empty',
      isEmbedded: isHosted(),
      hasSessionEndedFlag: sessionStorage.getItem(SESSION_ENDED_KEY) !== null,
      hasNoAutoSignInFlag:
        isTeamsTab() || sessionStorage.getItem(NO_AUTO_SIGN_IN_KEY) !== null,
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
      return { status: 'signed-out', error: null }
    }
    return empty.state
  })()
  return bootstrapPromise
}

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
  if (
    !sameHomeserver(credentials.homeserverUrl, config.homeserverUrl) &&
    !(await servesUser(credentials.homeserverUrl, credentials.userId))
  ) {
    return refuse('account_mismatch')
  }
  const { accounts: stored } = await readPersistentSessions(vaultOf(config))
  if (
    stored.filter(account => account.userId !== credentials.userId).length >=
    MAX_ACCOUNTS
  ) {
    return refuse('too_many_accounts')
  }
  const shared = connectSharedSession()
  const running = shared
    ? await runningWithin(shared.control, START_TIMEOUT_MS)
    : []
  if (!running) return refuse('chat_start_failed')
  const live = running.find(other => other.userId === credentials.userId)
  if (live) {
    await signOutCredentials(credentials).catch(() => undefined)
    if (live.homeserverUrl !== credentials.homeserverUrl) {
      throw new Error('account_mismatch')
    }
    const joined = await startAccount(config, live, current)
    if (typeof joined === 'string') throw new Error(startFailure(joined))
    await saveActiveSession(vaultOf(config), joined.userId)
    return joined
  }
  let started: ReadyAccount | NotStarted
  try {
    started = await startAccount(config, credentials, current)
  } catch (error) {
    await signOutCredentials(credentials).catch(() => undefined)
    throw error
  }
  if (typeof started === 'string') {
    await signOutCredentials(credentials).catch(() => undefined)
    throw new Error(startFailure(started))
  }
  await storePersistentSession(vaultOf(config), credentials)
  await saveActiveSession(vaultOf(config), started.userId)
  return started
}

async function addSupervisedAccount(
  config: AppConfig,
  fields: Omit<MatrixCredentials, 'isSupervised'>,
  current: readonly ReadyAccount[]
): Promise<ReadyAccount> {
  const credentials: MatrixCredentials = { ...fields, isSupervised: true }
  await storePersistentSession(vaultOf(config), credentials)
  try {
    const started = await startAccount(config, credentials, current)
    if (typeof started !== 'string') return started
    throw new Error(startFailure(started))
  } catch (error) {
    await forgetPersistentSession(vaultOf(config), credentials.userId)
    throw error
  }
}

function keepStorage(): void {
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
    const loginOptions = (
      homeserverUrl: string,
      user: string | null
    ): { deviceId: string | null; deviceName: string } => ({
      deviceId: user?.startsWith('@')
        ? readDeviceId(localStorage, { homeserverUrl, userId: user })
        : null,
      deviceName: deviceDisplayName(navigator.userAgent)
    })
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
        if (!isHosted()) {
          redirectToSso(config)
          return
        }
        const answer = isTeamsTab()
          ? signInWithTeams(config, ssoLoginUrl(config))
          : signInWithPopup(ssoLoginUrl(config))
        answer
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
        await endAccount(config, active)
        if (accounts.length > 1) {
          window.history.replaceState(null, '', '/')
          dropAccount(active.userId, 'signed-out')
          const next = accounts.find(
            account => account.userId !== active.userId
          )
          if (next) await saveActiveSession(vaultOf(config), next.userId)
          return
        }
        await signedOutLast(active)
      },
      signOutAll: async () => {
        for (const account of accounts) {
          await endAccount(config, account)
        }
        await signedOutLast({ homeserverUrl: '', userId: '' })
      },
      switchAccount: (userId, path = '/') => {
        if (!accounts.some(account => account.userId === userId)) return
        leaveCallsOfOthers(accounts, userId)
        void saveActiveSession(vaultOf(config), userId)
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
        const callback = await signInInPopup(ssoState =>
          buildSsoLoginUrl(
            choices.homeserverUrl,
            `${window.location.origin}${ADD_ACCOUNT_CALLBACK_PATH}?state=${ssoState}`,
            idpId ?? undefined
          )
        )
        const loginToken = readLoginToken(callback)
        if (!loginToken) throw new Error('sign-in-rejected')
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
        await endAccount(config, bot)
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
