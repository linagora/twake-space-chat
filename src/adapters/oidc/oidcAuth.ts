// Copied from the OIDC service of the Twake Mail React rewrite
// (common/src/features/auth/oidcAuth.ts), without its React store and Mail
// user fields. To be replaced by the shared OIDC package of twake-libs once
// it is published (twake-react-app §8): never extend this copy.
import * as client from 'openid-client'

import { type AuthSession } from '@/application/ports/AuthSession'

import { sanitizeReturnTo } from './returnTo'

/** sessionStorage key of the PKCE verifier, state and return path of a login */
export const PENDING_LOGIN_STORAGE_KEY = 'twake-chat.oidc.pending-login'
/** BroadcastChannel that ends the session in every tab */
export const SESSION_CHANNEL_NAME = 'twake-chat-session'
const SESSION_ENDED = 'session-ended'

/** Timeout of the discovery, then of every request to the SSO, in seconds */
const SSO_TIMEOUT_S = 10
/** Tolerated clock difference between the browser and the SSO, in seconds */
const CLOCK_SKEW_S = 300
/** Tokens are renewed this long before they expire */
const REFRESH_AHEAD_MS = 60_000
/** A token closer than this to its expiry is renewed before being sent */
const EXPIRY_LEEWAY_MS = 10_000

export interface OidcConfig {
  issuerUrl: string
  clientId: string
  scope: string
  redirectUri: string
  postLogoutRedirectUri: string
}

interface OidcTokens {
  accessToken: string
  refreshToken: string | null
  idToken: string | null
  /** Epoch milliseconds, null when the SSO does not tell */
  expiresAt: number | null
}

interface PendingLogin {
  codeVerifier: string
  state: string
  returnTo: string
}

type TokenResponse = client.TokenEndpointResponse &
  client.TokenEndpointResponseHelpers

export type StartLoginResult = { ok: true } | { ok: false; error: string }

export type LoginCallbackResult =
  | { ok: true; value: { returnTo: string } }
  | {
      ok: false
      error: 'missing-login-state' | 'token-exchange-failed'
      detail?: string
    }

export interface OidcDependencies {
  /** Holds the pending login across the SSO round trip */
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  redirect: (url: string) => void
  getCurrentPath: () => string
  now: () => number
  /** Tells the other tabs the session ended, and listens to them */
  broadcastSessionEnded: () => void
  onSessionEndedElsewhere: (onEnded: () => void) => () => void
}

export interface OidcAuthService extends AuthSession {
  /** Leaves for the SSO; `returnTo` is the in-app path to land on afterwards */
  startLogin: (returnTo: string) => Promise<StartLoginResult>
  /** Exchanges the authorization code of the `/callback` URL for tokens */
  handleCallback: (callbackUrl: URL) => Promise<LoginCallbackResult>
  /**
   * Renews the tokens with the refresh token. Concurrent calls share the
   * same request. Resolves false when there is no refresh token or the SSO
   * refuses it.
   */
  refresh: () => Promise<boolean>
  /** The `sub` of the signed-in user, for analytics; null when signed out */
  getSubject: () => string | null
  isAuthenticated: () => boolean
  /**
   * Ends the session in every tab, then leaves for the SSO logout endpoint.
   * Resolves once that navigation is requested.
   */
  logout: () => Promise<void>
  /** Drops the credentials held by this tab, without telling the others */
  clearLocalSession: () => void
}

export function makeBrowserDependencies(): OidcDependencies {
  const openChannel = (): BroadcastChannel | null =>
    typeof BroadcastChannel === 'function'
      ? new BroadcastChannel(SESSION_CHANNEL_NAME)
      : null

  return {
    storage: window.sessionStorage,
    redirect: url => {
      window.location.assign(url)
    },
    getCurrentPath: () =>
      window.location.pathname + window.location.search + window.location.hash,
    now: () => Date.now(),
    broadcastSessionEnded: () => {
      const channel = openChannel()
      channel?.postMessage(SESSION_ENDED)
      channel?.close()
    },
    onSessionEndedElsewhere: onEnded => {
      const channel = openChannel()
      if (!channel) return () => undefined
      channel.onmessage = (event: MessageEvent): void => {
        if (event.data === SESSION_ENDED) onEnded()
      }
      return () => {
        channel.close()
      }
    }
  }
}

function isPendingLogin(value: unknown): value is PendingLogin {
  return (
    typeof value === 'object' &&
    value !== null &&
    'codeVerifier' in value &&
    typeof value.codeVerifier === 'string' &&
    'state' in value &&
    typeof value.state === 'string' &&
    'returnTo' in value &&
    typeof value.returnTo === 'string'
  )
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function discoverConfiguration(
  config: OidcConfig
): Promise<client.Configuration> {
  const issuer = new URL(config.issuerUrl)
  return client.discovery(
    issuer,
    config.clientId,
    { [client.clockSkew]: CLOCK_SKEW_S },
    client.None(),
    {
      timeout: SSO_TIMEOUT_S,
      execute:
        issuer.protocol === 'http:'
          ? // An http issuer is a deliberate choice of the deployment (local stack)
            // eslint-disable-next-line @typescript-eslint/no-deprecated
            [client.allowInsecureRequests]
          : []
    }
  )
}

/**
 * OpenID Connect authentication: Authorization Code flow with PKCE (S256).
 *
 * The tokens are held in memory only: web storage is readable by any script
 * of the page, so a single XSS would hand them over. A reload goes through
 * the SSO again, which signs the user back in silently while their SSO
 * session lasts.
 */
export function createOidcAuthService(
  config: OidcConfig,
  dependencies: OidcDependencies = makeBrowserDependencies()
): OidcAuthService {
  let tokens: OidcTokens | null = null
  let subject: string | null = null
  let configurationPromise: Promise<client.Configuration> | null = null
  let pendingRefresh: Promise<boolean> | null = null
  let refreshTimer: ReturnType<typeof setTimeout> | null = null
  let isRedirecting = false

  // Another tab signed out: this one drops its credentials too
  dependencies.onSessionEndedElsewhere(clearLocalSession)

  async function fetchConfiguration(): Promise<client.Configuration> {
    configurationPromise ??= discoverConfiguration(config)
    try {
      return await configurationPromise
    } catch (error) {
      configurationPromise = null
      throw error
    }
  }

  function cancelScheduledRefresh(): void {
    if (refreshTimer !== null) clearTimeout(refreshTimer)
    refreshTimer = null
  }

  function scheduleRefresh(): void {
    cancelScheduledRefresh()
    if (!tokens?.refreshToken || tokens.expiresAt === null) return

    const remaining = tokens.expiresAt - dependencies.now()
    const delay = Math.max(remaining - REFRESH_AHEAD_MS, remaining / 2, 0)
    refreshTimer = setTimeout(refreshInBackground, delay)
  }

  function refreshInBackground(): void {
    refresh().catch((error: unknown) => {
      console.warn('[auth] Background token refresh failed', error)
    })
  }

  function saveTokens(response: TokenResponse): void {
    const expiresIn = response.expiresIn()
    tokens = {
      accessToken: response.access_token,
      refreshToken: response.refresh_token ?? tokens?.refreshToken ?? null,
      idToken: response.id_token ?? tokens?.idToken ?? null,
      expiresAt:
        expiresIn === undefined ? null : dependencies.now() + expiresIn * 1000
    }
    // A renewed ID token may carry fewer claims: keep the subject known
    subject = response.claims()?.sub ?? subject
    scheduleRefresh()
  }

  async function startLogin(returnTo: string): Promise<StartLoginResult> {
    if (isRedirecting) return { ok: true }
    isRedirecting = true
    try {
      const configuration = await fetchConfiguration()
      const codeVerifier = client.randomPKCECodeVerifier()
      const codeChallenge =
        await client.calculatePKCECodeChallenge(codeVerifier)
      const state = client.randomState()
      const pendingLogin: PendingLogin = {
        codeVerifier,
        state,
        returnTo: sanitizeReturnTo(returnTo)
      }
      dependencies.storage.setItem(
        PENDING_LOGIN_STORAGE_KEY,
        JSON.stringify(pendingLogin)
      )
      const authorizationUrl = client.buildAuthorizationUrl(configuration, {
        redirect_uri: config.redirectUri,
        scope: config.scope,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
        state
      })
      dependencies.redirect(authorizationUrl.href)
      return { ok: true }
    } catch (error) {
      isRedirecting = false
      return { ok: false, error: getErrorMessage(error) }
    }
  }

  function takePendingLogin(): PendingLogin | null {
    const raw = dependencies.storage.getItem(PENDING_LOGIN_STORAGE_KEY)
    dependencies.storage.removeItem(PENDING_LOGIN_STORAGE_KEY)
    if (raw === null) return null
    try {
      const parsed: unknown = JSON.parse(raw)
      return isPendingLogin(parsed) ? parsed : null
    } catch {
      return null
    }
  }

  async function handleCallback(
    callbackUrl: URL
  ): Promise<LoginCallbackResult> {
    // The SSO round trip is over: a later 401 may start a new one
    isRedirecting = false
    const pendingLogin = takePendingLogin()
    if (!pendingLogin) return { ok: false, error: 'missing-login-state' }

    try {
      const configuration = await fetchConfiguration()
      const response = await client.authorizationCodeGrant(
        configuration,
        callbackUrl,
        {
          pkceCodeVerifier: pendingLogin.codeVerifier,
          expectedState: pendingLogin.state
        }
      )
      saveTokens(response)
      return {
        ok: true,
        value: { returnTo: sanitizeReturnTo(pendingLogin.returnTo) }
      }
    } catch (error) {
      return {
        ok: false,
        error: 'token-exchange-failed',
        detail: getErrorMessage(error)
      }
    }
  }

  async function performRefresh(): Promise<boolean> {
    const refreshToken = tokens?.refreshToken
    if (!refreshToken) return false
    try {
      const configuration = await fetchConfiguration()
      const response = await client.refreshTokenGrant(
        configuration,
        refreshToken
      )
      // Signed out while the request was in flight
      if (tokens === null) return false
      saveTokens(response)
      return true
    } catch (error) {
      console.warn('[auth] Token refresh failed', getErrorMessage(error))
      return false
    }
  }

  async function refresh(): Promise<boolean> {
    pendingRefresh ??= performRefresh()
    const current = pendingRefresh
    try {
      return await current
    } finally {
      if (pendingRefresh === current) pendingRefresh = null
    }
  }

  async function getAuthorizationHeader(): Promise<string | null> {
    const expiresAt = tokens?.expiresAt ?? null
    if (
      expiresAt !== null &&
      expiresAt - dependencies.now() < EXPIRY_LEEWAY_MS
    ) {
      await refresh()
    }
    return tokens ? `Bearer ${tokens.accessToken}` : null
  }

  async function onUnauthorized(): Promise<boolean> {
    if (await refresh()) return true
    await startLogin(dependencies.getCurrentPath())
    return false
  }

  function clearLocalSession(): void {
    cancelScheduledRefresh()
    tokens = null
    subject = null
  }

  async function logout(): Promise<void> {
    const idToken = tokens?.idToken ?? null
    // Leaving for the SSO logout: a 401 meanwhile must not start a login,
    // whose redirection would replace this one
    isRedirecting = true
    clearLocalSession()
    dependencies.broadcastSessionEnded()
    try {
      const configuration = await fetchConfiguration()
      const parameters: Record<string, string> = {
        post_logout_redirect_uri: config.postLogoutRedirectUri
      }
      if (idToken) parameters.id_token_hint = idToken
      dependencies.redirect(
        client.buildEndSessionUrl(configuration, parameters).href
      )
    } catch (error) {
      // No end_session_endpoint, or the SSO is unreachable
      console.warn('[auth] SSO logout unavailable', getErrorMessage(error))
      dependencies.redirect(config.postLogoutRedirectUri)
    }
  }

  return {
    getAuthorizationHeader,
    onUnauthorized,
    startLogin,
    handleCallback,
    refresh,
    getSubject: () => subject,
    isAuthenticated: () => tokens !== null,
    logout,
    clearLocalSession
  }
}
