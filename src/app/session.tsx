import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'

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
import { startMatrixChat } from '@/adapters/matrix/startMatrixChat'
import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { makePostHogAnalytics } from '@/adapters/posthog/PostHogAnalytics'
import { TomDirectory } from '@/adapters/tom/TomDirectory'
import { TomRecoveryVault } from '@/adapters/tom/TomRecoveryVault'
import { discoverTwakeServices } from '@/adapters/tom/discoverTwakeServices'
import { type Analytics } from '@/application/ports/Analytics'

import { type AppConfig } from './config'
import { createChatApp, type ChatApp } from './createChatApp'

const RETURN_TO_KEY = 'twake-chat.return-to'
// Set at sign-out: the page must not sign back in by itself
const NO_AUTO_SIGN_IN_KEY = 'twake-chat.no-auto-sign-in'
const CALLBACK_PATH = '/callback'

export type SessionState =
  | { status: 'loading'; homeserverUrl: string }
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
}

const SessionContext = createContext<SessionApi | null>(null)

function makeAnalytics(config: AppConfig): Analytics {
  // Nothing leaves the browser without a configured PostHog (section 12)
  return config.posthogKey && config.posthogHost
    ? makePostHogAnalytics({
        key: config.posthogKey,
        host: config.posthogHost,
        appName: 'twake-chat',
        appVersion: '0.1.0'
      })
    : new InMemoryAnalytics()
}

let stopChat: (() => Promise<void>) | null = null

async function startSession(
  config: AppConfig,
  credentials: MatrixCredentials
): Promise<SessionState> {
  const chat = await startMatrixChat(credentials)
  const services = await discoverTwakeServices(config.homeserverUrl)
  const getAuthorizationHeader = (): string =>
    `Bearer ${credentials.accessToken}`
  const tomUrl = services.tomServerUrl
  const app = createChatApp({
    chatRepository: chat.repository,
    roomManagement: chat.roomManagement,
    encryption: chat.encryption,
    analytics: makeAnalytics(config),
    directory: tomUrl
      ? new TomDirectory(tomUrl, getAuthorizationHeader)
      : undefined,
    recoveryVault: tomUrl
      ? new TomRecoveryVault(tomUrl, getAuthorizationHeader)
      : undefined
  })
  stopChat = async () => {
    // Server side too: the token and the device go, as in any sign-out
    await chat.client.logout(true)
  }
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
    if (url.pathname === CALLBACK_PATH) {
      const loginToken = readLoginToken(url)
      const returnTo = sessionStorage.getItem(RETURN_TO_KEY) ?? '/'
      window.history.replaceState(null, '', returnTo)
      if (!loginToken) return { status: 'signed-out', error: null }
      try {
        const credentials = await loginWithToken(
          config.homeserverUrl,
          loginToken,
          localStorage
        )
        storeSession(sessionStorage, credentials)
        return await startSession(config, credentials)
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
      if (await isSessionValid(stored)) return startSession(config, stored)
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
      signOut: async () => {
        try {
          await stopChat?.()
        } catch {
          // The session ends here whatever the server says
        }
        localStorage.removeItem(deviceIdStorageKey(config.homeserverUrl))
        forgetSession(sessionStorage, config.homeserverUrl)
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
