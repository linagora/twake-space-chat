import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'

import { createSdk, type Sdk } from '@linagora/twake-sdk'

import { HttpAnalytics } from '@/adapters/analytics/HttpAnalytics'
import { TwakeScribe } from '@/adapters/assistant/TwakeScribe'
import { BrowserNotifier } from '@/adapters/browser/BrowserNotifier'
import { BrowserPushSubscriber } from '@/adapters/browser/BrowserPushSubscriber'
import {
  clearRoomListCaches,
  StorageRoomListCache
} from '@/adapters/browser/StorageRoomListCache'
import { pausedWhileHidden } from '@/adapters/browser/pausedWhileHidden'
import { driveUrlOf, TwakeDrivePicker } from '@/adapters/drive/TwakeDrivePicker'
import { lazyCallMedia } from '@/adapters/livekit/lazyCallMedia'
import { TwakeMailComposer } from '@/adapters/mail/TwakeMailComposer'
import {
  buildSsoLoginUrl,
  deviceIdStorageKey,
  loginWithToken,
  readLoginToken,
  type MatrixCredentials
} from '@/adapters/matrix/matrixLogin'
import {
  forgetPersistentSession,
  indexedDbSessionVault,
  readPersistentSession,
  storePersistentSession
} from '@/adapters/matrix/persistentSession'
import {
  isSessionValid,
  readRetryAfterSeconds
} from '@/adapters/matrix/sessionStore'
import { MeetActions } from '@/adapters/meet/MeetActions'
import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import {
  createTwakeOidcSession,
  type TwakeOidcSession
} from '@/adapters/oidc/TwakeOidcSession'
import { TwakeProxyGifs } from '@/adapters/proxy/TwakeProxyGifs'
import { TomBotProvisioning } from '@/adapters/tom/TomBotProvisioning'
import { TomDirectory } from '@/adapters/tom/TomDirectory'
import { TomRecoveryVault } from '@/adapters/tom/TomRecoveryVault'
import { TomUserSettings } from '@/adapters/tom/TomUserSettings'
import { discoverTwakeServices } from '@/adapters/tom/discoverTwakeServices'
import {
  commonSettingsUrlFor,
  type TwakeServices
} from '@/domain/twakeServices'
import { clearDrafts } from '@/ui/drafts'

import { APP_VERSION, type AppConfig } from './config'
import { createChatApp, type ChatApp } from './createChatApp'
import {
  isEmbedded,
  signInInPopup,
  signInSilently,
  signInWithPopup
} from './embedSignIn'
import { type MatrixServices } from './matrixSession'
import { toLocalPath } from './returnTo'
import { connectSharedSession, type SessionEvent } from './sharedSession'
import { openSsoFallbackWindow } from './ssoFallbackWindow'
import { getTwakeSpace } from './twakeSpace'

const RETURN_TO_KEY = 'twake-chat.return-to'
// Set at sign-out: the page must not sign back in by itself
const NO_AUTO_SIGN_IN_KEY = 'twake-chat.no-auto-sign-in'
const CALLBACK_PATH = '/callback'
// Set when the server ended the session: the sign-in screen says why
const SESSION_ENDED_KEY = 'twake-chat.session-ended'

// The Matrix session outlives the tabs, sealed in IndexedDB (D71)
const sessionVault = indexedDbSessionVault()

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
      /** The Twake platform of the user, for its bar (D64); null without it. */
      platform: Sdk | null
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
  twakeSso ??= createTwakeOidcSession(
    {
      ssoUrl: config.sso.url,
      clientId: config.sso.clientId,
      // `workplaceFqdn` names the platform of the user, for its bar (D64)
      scope: 'openid email profile workplaceFqdn',
      redirectUri: `${window.location.origin}${TWAKE_SSO_CALLBACK_PATH}`,
      postLogoutRedirectUri: window.location.origin,
      apiUrl: window.location.origin
    },
    // Inside Twake Space, the frame never leaves for the SSO (D39)
    isEmbedded() ? signInInPopup : undefined
  )
  return twakeSso
}

// Set when this tab left for the Twake SSO: a sign-in that fails never
// sends it there again
const TWAKE_SSO_TRIED_KEY = 'twake-chat.twake-sso-tried'

/**
 * The platform bar (D64) needs the id token of the Twake SSO, which lives
 * in memory: the page goes there once per load, silently while the session
 * of the identity provider lasts. Standalone only: the frame of Twake Space
 * may not leave (D39), and draws no bar. True when the page left.
 */
async function signInTwakeSso(config: AppConfig): Promise<boolean> {
  const sso = twakeSsoOf(config)
  if (
    !sso ||
    !config.twakeDriveUrl ||
    isEmbedded() ||
    sso.isAuthenticated() ||
    sessionStorage.getItem(TWAKE_SSO_TRIED_KEY) !== null
  ) {
    return false
  }
  sessionStorage.setItem(TWAKE_SSO_TRIED_KEY, '1')
  try {
    await sso.startLogin()
    return true
  } catch {
    // The SSO is out of reach: the local app bar does
    return false
  }
}

/** The client of the platform of the user, once the Twake SSO named it. */
function platformOf(config: AppConfig, localpart: string): Sdk | null {
  const sso = twakeSsoOf(config)
  const idToken = sso?.getIdToken()
  const workplaceFqdn = sso?.getWorkplaceFqdn()
  if (!sso || !config.twakeDriveUrl || !idToken || !workplaceFqdn) return null
  return createSdk({
    platformURL: driveUrlOf(config.twakeDriveUrl, {
      email: sso.getEmail() ?? `${localpart}@`,
      workplaceFqdn
    }),
    idToken
  })
}

const TAKE_OVER_KEY = 'twake-chat.take-over'

// Twake Space replaces the frame of Chat when the user opens another space
// (ADR 010): the old frame may still hold the lock for a moment
const EMBED_LOCK_WAIT_MS = 5_000

/**
 * One tab owns the keys store of a device: two Rust crypto instances on one
 * IndexedDB store corrupt it (DECISION.md D19). The lock is held as long as
 * the page lives; `steal` takes it from the other tab, which then reloads
 * and shows that this one took over. True when this tab holds it.
 */
function holdTabLock(name: string, steal: boolean): Promise<boolean> {
  // ponytail: browsers without Web Locks (none supported today) share the store
  if (!('locks' in navigator)) return Promise.resolve(true)
  const options: LockOptions = steal
    ? { steal: true }
    : isEmbedded()
      ? { signal: AbortSignal.timeout(EMBED_LOCK_WAIT_MS) }
      : { ifAvailable: true }
  return new Promise(resolve => {
    let isHeld = false
    navigator.locks
      .request(name, options, lock => {
        isHeld = lock !== null
        resolve(isHeld)
        return lock ? new Promise<void>(() => undefined) : undefined
      })
      .catch(() => {
        // Stolen by another tab: this one stops using the store at once
        if (isHeld) window.location.reload()
        // Still held elsewhere after the wait of a frame
        else resolve(false)
      })
  })
}

/** Back to the start: the room list, or the same room in Twake Space. */
function restart(): void {
  if (isEmbedded()) window.location.reload()
  else window.location.assign('/')
}

/**
 * The Matrix client shared by the tabs (D19), outside Twake Space: the frame
 * keeps its own, its storage is apart from the tabs anyway.
 */
function sharedSessionOfPage(): ReturnType<typeof connectSharedSession> {
  return isEmbedded() ? null : connectSharedSession()
}

async function startOwnedSession(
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
      steal
    })
    if (!started.ok) return { status: 'other-tab' }
    // The session another tab started, when one runs
    await storePersistentSession(sessionVault, started.credentials)
    shared.control.subscribeEvents(event => {
      void onSessionEvent(config, event)
    })
    return startSession(config, started.credentials, shared.services, services)
  }
  const isOwner = await holdTabLock(`twake-chat:${config.homeserverUrl}`, steal)
  if (!isOwner) return { status: 'other-tab' }
  // The client of the page, loaded only where no shared worker runs it
  const { openDeviceSearchIndex, startMatrixServices } =
    await import('./matrixSession')
  const matrix = await startMatrixServices(credentials, {
    searchIndex: openDeviceSearchIndex(credentials),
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
  event: SessionEvent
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
  const getAuthorizationHeader = (): string =>
    `Bearer ${credentials.accessToken}`
  const tomUrl = services.tomServerUrl
  // The events go to ToM, which publishes them (D26); ANALYTICS_URL overrides
  const analyticsUrl =
    config.analyticsUrl ?? (tomUrl ? `${tomUrl}/_twake/v1/analytics` : null)
  const pushSubscriber = new BrowserPushSubscriber()
  const localpart = credentials.userId.replace(/^@/, '').split(':')[0] ?? ''
  const app = createChatApp({
    chatRepository: matrix.chatRepository,
    roomManagement: matrix.roomManagement,
    encryption: matrix.encryption,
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
    // An OpenID token, never the access token: the proxy is another service
    gifs: config.twakeProxyUrl
      ? new TwakeProxyGifs(config.twakeProxyUrl, () =>
          matrix.session.getOpenIdToken()
        )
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
    searchIndex: matrix.searchIndex,
    // The one choice covers the analytics and the error reports (D40)
    consentStore:
      analyticsUrl || config.sentry ? matrix.consentStore : undefined,
    consentScope: analyticsUrl
      ? config.sentry
        ? 'both'
        : 'analytics'
      : 'errors',
    webPush: config.webPush
      ? {
          config: config.webPush,
          subscriber: pushSubscriber,
          pusher: matrix.pushPusher
        }
      : undefined,
    calls: matrix.calls,
    callMedia: lazyCallMedia(),
    // What Meet does in a call beyond the media (D30), when it is there
    meetingActions: services.meet
      ? new MeetActions(services.meet.baseUrl)
      : undefined,
    meetFeatures: services.meet?.features ?? null,
    presence: pausedWhileHidden(matrix.presence),
    polls: matrix.polls,
    drivePicker: (() => {
      const sso = twakeSsoOf(config)
      return config.twakeDriveUrl && sso
        ? new TwakeDrivePicker(config.twakeDriveUrl, sso, localpart)
        : undefined
    })(),
    // The stack of the workplace that serves Drive serves the assistant too
    scribe: (() => {
      const sso = twakeSsoOf(config)
      return config.twakeDriveUrl && sso
        ? new TwakeScribe(config.twakeDriveUrl, sso, localpart)
        : undefined
    })(),
    // and sends the intent of the composer to Twake Mail (D65)
    mailComposer: (() => {
      const sso = twakeSsoOf(config)
      return config.twakeDriveUrl && sso
        ? new TwakeMailComposer(config.twakeDriveUrl, sso, localpart)
        : undefined
    })()
  })
  stopChat = async () => {
    app.analyticsConsent?.end()
    await app.callControls?.leave('pointer')
    // This browser stops receiving: Synapse drops the pusher with the device
    await pushSubscriber.unsubscribe().catch(() => undefined)
    await matrix.session.signOut()
  }
  return {
    status: 'ready',
    app,
    userId: credentials.userId,
    accountKey: credentials.userId,
    platform: platformOf(config, localpart)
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
      localStorage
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
    // Back from the Twake SSO (Drive, D36): its tokens, then the Matrix
    // session of the tab as on a reload
    const sso = twakeSsoOf(config)
    if (url.pathname === TWAKE_SSO_CALLBACK_PATH && sso) {
      const signedIn = await sso.completeLogin().catch(() => null)
      if (signedIn) sessionStorage.removeItem(TWAKE_SSO_TRIED_KEY)
      window.history.replaceState(
        null,
        '',
        toLocalPath(signedIn?.returnTo ?? '/')
      )
    }
    if (url.pathname === CALLBACK_PATH) {
      const returnTo = toLocalPath(sessionStorage.getItem(RETURN_TO_KEY))
      window.history.replaceState(null, '', returnTo)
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
      const callback = await signInSilently(redirect =>
        buildSsoLoginUrl(config.homeserverUrl, redirect, config.ssoIdpId)
      ).catch(() => null)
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
        signInWithPopup(redirect =>
          buildSsoLoginUrl(config.homeserverUrl, redirect, config.ssoIdpId)
        )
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
