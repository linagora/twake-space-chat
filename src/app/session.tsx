import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'

import { type Sdk } from '@linagora/twake-sdk'

import { clearRoomListCaches } from '@/adapters/browser/StorageRoomListCache'
import { WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import {
  buildSsoLoginUrl,
  deviceIdStorageKey,
  loginWithToken,
  readLoginToken,
  type MatrixCredentials
} from '@/adapters/matrix/matrixLogin'
import {
  forgetPersistentSession,
  STORE_KEY_UNREADABLE,
  indexedDbSessionVault,
  readPersistentSession,
  storePersistentSession
} from '@/adapters/matrix/persistentSession'
import {
  isSessionValid,
  readRetryAfterSeconds
} from '@/adapters/matrix/sessionStore'
import { DEVICE_KEYS_DIVERGED } from '@/adapters/matrix/startMatrixChat'
import { REKEY_MESSAGE } from '@/adapters/matrix/storeKey'
import { discoverTwakeServices } from '@/adapters/tom/discoverTwakeServices'
import { type TwakeServices } from '@/domain/twakeServices'
import { clearDrafts } from '@/ui/drafts'

import { type AppConfig } from './config'
import { type ChatApp } from './createChatApp'
import { deviceDisplayName } from './deviceName'
import { isEmbedded, signInSilently, signInWithPopup } from './embedSignIn'
import { type MatrixServices } from './matrixSession'
import { type SharedSessionEvent } from './matrixWorker'
import { toLocalPath } from './returnTo'
import { connectSharedSession } from './sharedSession'
import { openSsoFallbackWindow } from './ssoFallbackWindow'
import { newSsoState, takeSsoState } from './ssoState'
import { holdStoreLock } from './storeLock'
import { getTwakeSpace } from './twakeSpace'
import {
  completeTwakeSso,
  platformOf,
  signInTwakeSso,
  twakeSsoOf
} from './twakeSso'
import { wireChatApp } from './wireChatApp'

const RETURN_TO_KEY = 'twake-chat.return-to'
// Set at sign-out: the page must not sign back in by itself
const NO_AUTO_SIGN_IN_KEY = 'twake-chat.no-auto-sign-in'
const CALLBACK_PATH = '/callback'
// Set when the server ended the session: the sign-in screen says why
const SESSION_ENDED_KEY = 'twake-chat.session-ended'

// The Matrix session outlives the tabs, sealed in IndexedDB (D72)
const sessionVault = indexedDbSessionVault()

type SessionState =
  | { status: 'loading'; homeserverUrl: string }
  /** Another tab of this browser holds the session (its keys store). */
  | { status: 'other-tab' }
  | { status: 'signed-out'; error: string | null }
  | {
      status: 'ready'
      app: ChatApp
      userId: string
      /** Keys the cache of the screens: one per account. */
      accountKey: string
      /** The Twake platform of the user, for its bar (D64); null without it. */
      platform: Sdk | null
    }

interface SessionApi {
  state: SessionState
  signIn: () => void
  signOut: () => Promise<void>
  /** Uses the session in this tab; the other tab gives it up. */
  takeOver: () => void
}

const SessionContext = createContext<SessionApi | null>(null)

let stopChat: (() => Promise<void>) | null = null

const TAKE_OVER_KEY = 'twake-chat.take-over'

// Twake Space replaces the frame of Chat when the user opens another space
// (ADR 010): the old frame may still hold the lock for a moment
const EMBED_LOCK_WAIT_MS = 5_000

/**
 * One tab owns the keys store of a device (D19), as long as the page lives;
 * `steal` takes it from the other tab, which then reloads and shows that
 * this one took over. True when this tab holds it.
 */
async function holdTabLock(
  homeserverUrl: string,
  steal: boolean
): Promise<boolean> {
  // ponytail: browsers without Web Locks (none supported today) share the store
  if (!('locks' in navigator)) return true
  const lock = await holdStoreLock(
    homeserverUrl,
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
 * The Matrix client shared by the tabs (D19), the frame of Twake Space
 * included: when Space and Chat are same-site, the frame shares the storage
 * and the locks of the tabs, and its own client would lock them out.
 */
function sharedSessionOfPage(): ReturnType<typeof connectSharedSession> {
  return connectSharedSession()
}

/**
 * Starts the session; an old keys store moved to a new device (D218) signs
 * in again at once, without a prompt while the SSO session lives.
 */
async function startOwnedSession(
  config: AppConfig,
  credentials: MatrixCredentials
): Promise<SessionState> {
  try {
    return await startOwnedSessionOnce(config, credentials)
  } catch (error) {
    const isRekey = error instanceof Error && error.message === REKEY_MESSAGE
    const isLost =
      error instanceof Error &&
      (error.message === STORE_KEY_UNREADABLE ||
        error.message === DEVICE_KEYS_DIVERGED)
    if (!isRekey && !isLost) throw error
    // A key that cannot be opened, or a store the server does not know,
    // loses the keys of the device for good
    if (isLost) {
      const { abandonDevice } = await import('@/adapters/matrix/rekeyDevice')
      await abandonDevice(sessionVault, credentials)
    }
    // The old device is gone: a new one signs in (its id is forgotten),
    // with no end reason and no pause of the automatic sign-in
    await forgetPersistentSession(sessionVault, config.homeserverUrl)
    localStorage.removeItem(deviceIdStorageKey(config.homeserverUrl))
    clearRoomListCaches(localStorage)
    if (isEmbedded()) window.location.reload()
    else redirectToSso(config)
    return { status: 'loading', homeserverUrl: config.homeserverUrl }
  }
}

async function startOwnedSessionOnce(
  config: AppConfig,
  credentials: MatrixCredentials
): Promise<SessionState> {
  if (await signInTwakeSso(config)) {
    return { status: 'loading', homeserverUrl: config.homeserverUrl }
  }
  const steal = sessionStorage.getItem(TAKE_OVER_KEY) !== null
  sessionStorage.removeItem(TAKE_OVER_KEY)
  const services = await discoverTwakeServices(config.homeserverUrl)
  const shared = sharedSessionOfPage()
  if (shared) {
    const started = await shared.control.start(credentials, {
      liveKitUrl: services.liveKitUrl,
      ...(isEmbedded() && { waitMs: EMBED_LOCK_WAIT_MS })
    })
    // The session another tab started, when one runs
    await storePersistentSession(sessionVault, started)
    shared.control.subscribeEvents(event => {
      void onSessionEvent(config, event)
    })
    return startSession(config, started, shared.services, services)
  }
  const isOwner = await holdTabLock(config.homeserverUrl, steal)
  if (!isOwner) return { status: 'other-tab' }
  // The client of the page, loaded only where no shared worker runs it
  const { openDeviceSearchIndex, startMatrixServices } =
    await import('./matrixSession')
  const matrix = await startMatrixServices(credentials, {
    openSearchIndex: key => openDeviceSearchIndex(credentials, key),
    openSsoFallback: openSsoFallbackWindow,
    liveKitUrl: services.liveKitUrl
  })
  matrix.session.subscribeEnd(event => {
    void onSessionEvent(config, event)
  })
  return startSession(config, credentials, matrix, services)
}

/** Forgets the session of this browser, at sign-out or when the server ended it. */
async function forgetTabSession(config: AppConfig): Promise<void> {
  await forgetPersistentSession(sessionVault, config.homeserverUrl)
  localStorage.removeItem(deviceIdStorageKey(config.homeserverUrl))
  clearRoomListCaches(localStorage)
  clearDrafts(sessionStorage)
  sessionStorage.setItem(NO_AUTO_SIGN_IN_KEY, '1')
}

/** The session ended, here or in another tab, or another owner took it. */
async function onSessionEvent(
  config: AppConfig,
  event: SharedSessionEvent
): Promise<void> {
  switch (event) {
    case 'taken-over':
      // The keys store is another tab's now: this one says so
      window.location.reload()
      return
    case 'soft':
      // Soft logout: the device and its keys stay; signing in again resumes
      // (in Twake Space, silently on the reload)
      await forgetPersistentSession(sessionVault, config.homeserverUrl)
      if (isEmbedded()) window.location.reload()
      else redirectToSso(config)
      return
    case 'hard':
      await forgetTabSession(config)
      sessionStorage.setItem(SESSION_ENDED_KEY, '1')
      restart()
      return
    case 'signed-out':
      await forgetTabSession(config)
      restart()
  }
}

function startSession(
  config: AppConfig,
  credentials: MatrixCredentials,
  matrix: MatrixServices,
  services: TwakeServices
): SessionState {
  const localpart = credentials.userId.replace(/^@/, '').split(':')[0] ?? ''
  // One token of the stack for Drive, the scribe and Twake Mail
  const sso = twakeSsoOf(config)
  const workplace =
    config.twakeDriveUrl && sso
      ? new WorkplaceStack(config.twakeDriveUrl, sso, localpart)
      : null
  const { app, stop } = wireChatApp(
    config,
    credentials,
    matrix,
    services,
    workplace
  )
  stopChat = stop
  return {
    status: 'ready',
    app,
    userId: credentials.userId,
    accountKey: credentials.userId,
    platform: platformOf(config, localpart)
  }
}

/** The SSO of Synapse, back on `redirect`. */
function ssoLoginUrl(config: AppConfig): (redirect: string) => string {
  return redirect =>
    buildSsoLoginUrl(config.homeserverUrl, redirect, config.ssoIdpId)
}

function redirectToSso(config: AppConfig): void {
  sessionStorage.setItem(
    RETURN_TO_KEY,
    window.location.pathname === CALLBACK_PATH
      ? '/'
      : window.location.pathname + window.location.search
  )
  window.location.assign(
    ssoLoginUrl(config)(
      `${window.location.origin}${CALLBACK_PATH}?state=${newSsoState(sessionStorage)}`
    )
  )
}

/** Exchanges the `loginToken` of an SSO callback for the session of the tab. */
async function signInWith(
  config: AppConfig,
  callback: URL
): Promise<SessionState> {
  const loginToken = readLoginToken(callback)
  if (!loginToken) return { status: 'signed-out', error: null }
  try {
    const credentials = await loginWithToken(
      config.homeserverUrl,
      loginToken,
      localStorage,
      deviceDisplayName(navigator.userAgent)
    )
    await storePersistentSession(sessionVault, credentials)
    return await startOwnedSession(config, credentials)
  } catch (error) {
    const retryAfter = readRetryAfterSeconds(error)
    if (retryAfter !== null) {
      return {
        status: 'signed-out',
        error: `rate-limited:${String(retryAfter)}`
      }
    }
    return {
      status: 'signed-out',
      error: error instanceof Error ? error.message : String(error)
    }
  }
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
      // A link this tab did not ask for would sign it into another account
      if (!takeSsoState(sessionStorage, url.searchParams.get('state'))) {
        return { status: 'signed-out', error: 'sign-in-rejected' }
      }
      return signInWith(config, url)
    }
    // Another tab signed in: this one joins its session (D19)
    const running = await sharedSessionOfPage()?.control.current()
    if (running?.homeserverUrl === config.homeserverUrl) {
      return startOwnedSession(config, running)
    }
    // A reload, or a tab opened after the others closed: the session of
    // this browser, without signing in again
    const stored = await readPersistentSession(
      sessionVault,
      config.homeserverUrl
    ).catch(() => null)
    if (stored) {
      if (await isSessionValid(stored)) {
        return startOwnedSession(config, stored)
      }
      await forgetPersistentSession(sessionVault, config.homeserverUrl)
    }
    // In Twake Space, the frame signs in without leaving its page (D39)
    if (isEmbedded()) {
      if (sessionStorage.getItem(SESSION_ENDED_KEY) !== null) {
        sessionStorage.removeItem(SESSION_ENDED_KEY)
        return { status: 'signed-out', error: 'session-ended' }
      }
      if (sessionStorage.getItem(NO_AUTO_SIGN_IN_KEY) !== null) {
        return { status: 'signed-out', error: null }
      }
      const callback = await signInSilently(ssoLoginUrl(config)).catch(
        () => null
      )
      if (callback) return signInWith(config, callback)
      // Not signed in at the SSO: Twake Space signs the user in again, and
      // the sign-in button opens a popup meanwhile
      getTwakeSpace()?.notifyLoginRequired()
      return { status: 'signed-out', error: null }
    }
    // A device from a previous sign-in: the SSO signs back in silently
    if (
      localStorage.getItem(deviceIdStorageKey(config.homeserverUrl)) !== null &&
      sessionStorage.getItem(NO_AUTO_SIGN_IN_KEY) === null
    ) {
      redirectToSso(config)
      return { status: 'loading', homeserverUrl: config.homeserverUrl }
    }
    if (sessionStorage.getItem(SESSION_ENDED_KEY) !== null) {
      sessionStorage.removeItem(SESSION_ENDED_KEY)
      return { status: 'signed-out', error: 'session-ended' }
    }
    return { status: 'signed-out', error: null }
  })()
  return bootstrapPromise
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

  useEffect(() => {
    let isCurrent = true
    bootstrap(config)
      .then(next => {
        if (isCurrent) setState(next)
        return next
      })
      .catch(() => undefined)
    return () => {
      isCurrent = false
    }
  }, [config])

  const api = useMemo(
    (): SessionApi => ({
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
            return signInWith(config, callback)
          })
          .catch((error: unknown) => ({
            status: 'signed-out' as const,
            error: error instanceof Error ? error.message : String(error)
          }))
          .then(setState)
          .catch(() => undefined)
      },
      takeOver: () => {
        sessionStorage.setItem(TAKE_OVER_KEY, '1')
        window.location.reload()
      },
      signOut: async () => {
        try {
          await stopChat?.()
        } catch {
          // The session ends here whatever the server says
        }
        await forgetTabSession(config)
        restart()
      }
    }),
    [state, config]
  )

  return (
    <SessionContext.Provider value={api}>{children}</SessionContext.Provider>
  )
}

export function useSession(): SessionApi {
  const api = useContext(SessionContext)
  if (!api) throw new Error('useSession needs a SessionProvider')
  return api
}
