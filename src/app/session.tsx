import { HttpApiEvent } from 'matrix-js-sdk'
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'

import { HttpAnalytics } from '@/adapters/analytics/HttpAnalytics'
import { BrowserNotifier } from '@/adapters/browser/BrowserNotifier'
import { BrowserPushSubscriber } from '@/adapters/browser/BrowserPushSubscriber'
import {
  clearRoomListCaches,
  StorageRoomListCache
} from '@/adapters/browser/StorageRoomListCache'
import { TwakeDrivePicker } from '@/adapters/drive/TwakeDrivePicker'
import { WorkerSearchIndex } from '@/adapters/indexeddb/searchIndexWorker'
import { LiveKitCallMedia } from '@/adapters/livekit/LiveKitCallMedia'
import { MatrixCalls } from '@/adapters/matrix/MatrixCalls'
import { MatrixConsentStore } from '@/adapters/matrix/MatrixConsentStore'
import { MatrixPushPusher } from '@/adapters/matrix/MatrixPushPusher'
import {
  buildSsoLoginUrl,
  deviceIdStorageKey,
  loginWithToken,
  readLoginToken,
  type MatrixCredentials
} from '@/adapters/matrix/matrixLogin'
import {
  forgetSession,
  isSessionValid,
  readRetryAfterSeconds,
  readStoredSession,
  storeSession
} from '@/adapters/matrix/sessionStore'
import { makeSsoReauthenticate } from '@/adapters/matrix/ssoReauthenticate'
import {
  cryptoDatabasePrefix,
  startMatrixChat
} from '@/adapters/matrix/startMatrixChat'
import { MeetActions } from '@/adapters/meet/MeetActions'
import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import {
  createTwakeOidcSession,
  type TwakeOidcSession
} from '@/adapters/oidc/TwakeOidcSession'
import { TomBotProvisioning } from '@/adapters/tom/TomBotProvisioning'
import { TomDirectory } from '@/adapters/tom/TomDirectory'
import { TomRecoveryVault } from '@/adapters/tom/TomRecoveryVault'
import { TomUserSettings } from '@/adapters/tom/TomUserSettings'
import { discoverTwakeServices } from '@/adapters/tom/discoverTwakeServices'
import { commonSettingsUrlFor } from '@/domain/twakeServices'
import { clearDrafts } from '@/ui/drafts'

import { APP_VERSION, type AppConfig } from './config'
import { createChatApp, type ChatApp } from './createChatApp'
import { toLocalPath } from './returnTo'
import { openSsoFallbackWindow } from './ssoFallbackWindow'

const RETURN_TO_KEY = 'twake-chat.return-to'
// Set at sign-out: the page must not sign back in by itself
const NO_AUTO_SIGN_IN_KEY = 'twake-chat.no-auto-sign-in'
const CALLBACK_PATH = '/callback'
// Set when the server ended the session: the sign-in screen says why
const SESSION_ENDED_KEY = 'twake-chat.session-ended'

export type SessionState =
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
    }

export interface SessionApi {
  state: SessionState
  signIn: () => void
  signOut: () => Promise<void>
  /** Uses the session in this tab; the other tab gives it up. */
  takeOver: () => void
}

const SessionContext = createContext<SessionApi | null>(null)

let stopChat: (() => Promise<void>) | null = null

// The Twake SSO, apart from the Matrix one (D4): only Drive asks for it
// (D36), on demand; its tokens live in this page's memory
const TWAKE_SSO_CALLBACK_PATH = '/oidc/callback'
let twakeSso: TwakeOidcSession | null = null
function twakeSsoOf(config: AppConfig): TwakeOidcSession | null {
  if (!config.sso) return null
  twakeSso ??= createTwakeOidcSession({
    ssoUrl: config.sso.url,
    clientId: config.sso.clientId,
    scope: 'openid email profile',
    redirectUri: `${window.location.origin}${TWAKE_SSO_CALLBACK_PATH}`,
    postLogoutRedirectUri: window.location.origin,
    apiUrl: window.location.origin
  })
  return twakeSso
}

const TAKE_OVER_KEY = 'twake-chat.take-over'

/**
 * One tab owns the keys store of a device: two Rust crypto instances on one
 * IndexedDB store corrupt it (DECISION.md D19). The lock is held as long as
 * the page lives; `steal` takes it from the other tab, which then reloads
 * and shows that this one took over. True when this tab holds it.
 */
function holdTabLock(name: string, steal: boolean): Promise<boolean> {
  // ponytail: browsers without Web Locks (none supported today) share the store
  if (!('locks' in navigator)) return Promise.resolve(true)
  return new Promise(resolve => {
    navigator.locks
      .request(name, steal ? { steal: true } : { ifAvailable: true }, lock => {
        resolve(lock !== null)
        return lock ? new Promise<void>(() => undefined) : undefined
      })
      .catch(() => {
        // Stolen by another tab: this one stops using the store at once
        window.location.reload()
      })
  })
}

async function startOwnedSession(
  config: AppConfig,
  credentials: MatrixCredentials
): Promise<SessionState> {
  const steal = sessionStorage.getItem(TAKE_OVER_KEY) !== null
  sessionStorage.removeItem(TAKE_OVER_KEY)
  const isOwner = await holdTabLock(`twake-chat:${config.homeserverUrl}`, steal)
  return isOwner ? startSession(config, credentials) : { status: 'other-tab' }
}

async function startSession(
  config: AppConfig,
  credentials: MatrixCredentials
): Promise<SessionState> {
  const searchIndexName = `twake-chat-search:${cryptoDatabasePrefix(credentials)}`
  // Indexing and search run off the main thread (D21)
  const searchWorker = new Worker(
    new URL('../adapters/indexeddb/searchIndex.worker.ts', import.meta.url),
    { type: 'module' }
  )
  const searchIndex = new WorkerSearchIndex(searchWorker, searchIndexName)
  // The worker lets go of the database, then it can be deleted with its key
  const deleteSearchIndex = async (): Promise<void> => {
    await searchIndex.close().catch(() => undefined)
    searchWorker.terminate()
    indexedDB.deleteDatabase(searchIndexName)
  }
  const chat = await startMatrixChat(credentials, {
    searchIndex,
    reauthenticate: makeSsoReauthenticate(
      config.homeserverUrl,
      openSsoFallbackWindow
    )
  })
  const services = await discoverTwakeServices(config.homeserverUrl)
  const getAuthorizationHeader = (): string =>
    `Bearer ${credentials.accessToken}`
  const tomUrl = services.tomServerUrl
  // The events go to ToM, which publishes them (D26); ANALYTICS_URL overrides
  const analyticsUrl =
    config.analyticsUrl ?? (tomUrl ? `${tomUrl}/_twake/v1/analytics` : null)
  const pushSubscriber = new BrowserPushSubscriber()
  const app = createChatApp({
    chatRepository: chat.repository,
    roomManagement: chat.roomManagement,
    encryption: chat.encryption,
    // Nothing leaves the browser without an analytics endpoint (§12)
    analytics: analyticsUrl
      ? new HttpAnalytics({
          url: analyticsUrl,
          app: 'twake-chat',
          version: APP_VERSION,
          getAccessToken: () => credentials.accessToken
        })
      : new InMemoryAnalytics(),
    directory: tomUrl
      ? new TomDirectory(tomUrl, getAuthorizationHeader)
      : undefined,
    botProvisioning: tomUrl
      ? new TomBotProvisioning(tomUrl, getAuthorizationHeader)
      : undefined,
    recoveryVault: tomUrl
      ? new TomRecoveryVault(tomUrl, getAuthorizationHeader)
      : undefined,
    // The theme of the common settings, shared by the Twake apps (D38)
    userSettings:
      tomUrl && services.commonSettings
        ? new TomUserSettings(
            tomUrl,
            credentials.userId,
            getAuthorizationHeader
          )
        : undefined,
    commonSettingsUrl: services.commonSettings
      ? commonSettingsUrlFor(services.commonSettings, credentials.userId)
      : null,
    roomListCache: new StorageRoomListCache(localStorage, credentials.userId),
    notifier: new BrowserNotifier(localStorage),
    searchIndex,
    consentStore: analyticsUrl
      ? new MatrixConsentStore(chat.client)
      : undefined,
    webPush: config.webPush
      ? {
          config: config.webPush,
          subscriber: pushSubscriber,
          pusher: new MatrixPushPusher(chat.client)
        }
      : undefined,
    calls: new MatrixCalls(chat.client, () =>
      Promise.resolve(services.liveKitUrl)
    ),
    callMedia: new LiveKitCallMedia(),
    // What Meet does in a call beyond the media (D30), when it is there
    meetingActions: services.meet
      ? new MeetActions(services.meet.baseUrl)
      : undefined,
    meetFeatures: services.meet?.features ?? null,
    drivePicker: (() => {
      const sso = twakeSsoOf(config)
      return config.twakeDriveUrl && sso
        ? new TwakeDrivePicker(
            config.twakeDriveUrl,
            sso,
            credentials.userId.replace(/^@/, '').split(':')[0] ?? ''
          )
        : undefined
    })()
  })
  stopChat = async () => {
    app.analyticsConsent?.end()
    await app.callControls?.leave('pointer')
    // This browser stops receiving: Synapse drops the pusher with the device
    await pushSubscriber.unsubscribe().catch(() => undefined)
    // Server side too: the token and the device go, as in any sign-out
    await chat.client.logout(true)
    // Then the keys and the cache of this device, which no longer exists
    await chat.client.clearStores()
    await deleteSearchIndex()
  }
  // The server ended the session (token expired or revoked, device removed)
  const endSession = async (isSoft: boolean): Promise<void> => {
    chat.stop()
    forgetSession(sessionStorage, config.homeserverUrl)
    if (isSoft) {
      // Soft logout: the device and its keys stay; signing in again resumes
      redirectToSso(config)
      return
    }
    localStorage.removeItem(deviceIdStorageKey(config.homeserverUrl))
    clearRoomListCaches(localStorage)
    clearDrafts(sessionStorage)
    sessionStorage.setItem(NO_AUTO_SIGN_IN_KEY, '1')
    sessionStorage.setItem(SESSION_ENDED_KEY, '1')
    try {
      await chat.client.clearStores()
      await deleteSearchIndex()
    } catch {
      // The keys of a device the server removed are useless anyway
    }
    window.location.assign('/')
  }
  chat.client.once(HttpApiEvent.SessionLoggedOut, error => {
    void endSession(error.data.soft_logout === true)
  })
  return {
    status: 'ready',
    app,
    userId: credentials.userId,
    accountKey: credentials.userId
  }
}

function redirectToSso(config: AppConfig): void {
  sessionStorage.setItem(
    RETURN_TO_KEY,
    window.location.pathname === CALLBACK_PATH
      ? '/'
      : window.location.pathname + window.location.search
  )
  window.location.assign(
    buildSsoLoginUrl(
      config.homeserverUrl,
      `${window.location.origin}${CALLBACK_PATH}`,
      config.ssoIdpId
    )
  )
}

// One bootstrap per page: the login token can be used once, and React
// StrictMode runs effects twice in development
let bootstrapPromise: Promise<SessionState> | null = null

function bootstrap(config: AppConfig): Promise<SessionState> {
  bootstrapPromise ??= (async (): Promise<SessionState> => {
    const url = new URL(window.location.href)
    // Back from the Twake SSO (Drive, D36): its tokens, then the Matrix
    // session of the tab as on a reload
    const sso = twakeSsoOf(config)
    if (url.pathname === TWAKE_SSO_CALLBACK_PATH && sso) {
      const signedIn = await sso.completeLogin().catch(() => null)
      window.history.replaceState(
        null,
        '',
        toLocalPath(signedIn?.returnTo ?? '/')
      )
    }
    if (url.pathname === CALLBACK_PATH) {
      const loginToken = readLoginToken(url)
      const returnTo = toLocalPath(sessionStorage.getItem(RETURN_TO_KEY))
      window.history.replaceState(null, '', returnTo)
      if (!loginToken) return { status: 'signed-out', error: null }
      try {
        const credentials = await loginWithToken(
          config.homeserverUrl,
          loginToken,
          localStorage
        )
        storeSession(sessionStorage, credentials)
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
    // A reload: the session of this tab, without signing in again
    const stored = readStoredSession(sessionStorage, config.homeserverUrl)
    if (stored) {
      if (await isSessionValid(stored)) {
        return startOwnedSession(config, stored)
      }
      forgetSession(sessionStorage, config.homeserverUrl)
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
        redirectToSso(config)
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
        localStorage.removeItem(deviceIdStorageKey(config.homeserverUrl))
        forgetSession(sessionStorage, config.homeserverUrl)
        clearRoomListCaches(localStorage)
        clearDrafts(sessionStorage)
        sessionStorage.setItem(NO_AUTO_SIGN_IN_KEY, '1')
        window.location.assign('/')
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
