import * as client from 'openid-client'

import {
  completeLogin,
  configureAuth,
  getAccessToken,
  logOut,
  onSessionEndedElsewhere,
  setTokenSet,
  startLogin,
  type AuthConfig
} from '@linagora/twake-oidc'

import { ignoreExpected } from '@/domain/expected'

export interface TwakeOidcSession {
  /** Value of the `Authorization` header, null when signed out. */
  getAuthorizationHeader: () => Promise<string | null>
  /**
   * Called when the server answers 401: false, the user was sent back to
   * sign in (nothing renews the tokens).
   */
  onUnauthorized: () => Promise<boolean>
  /**
   * Sends the user to the SSO; they come back on the redirect URI. With
   * `signInInPopup`, the SSO opens in a popup and this resolves signed in.
   */
  startLogin: () => Promise<void>
  /**
   * The SSO in a popup, the page stays: for a sign-in a click asks for
   * (Scribe, Drive), which must not reload what the user was writing.
   */
  startLoginInPopup: () => Promise<void>
  /**
   * The SSO in a hidden frame, with `prompt=none`: resolves signed in while
   * the session of the identity provider lasts, else rejects. The page
   * neither leaves nor loads again (D511).
   */
  startLoginSilently: () => Promise<void>
  /**
   * On the redirect URI: finishes the sign-in. The path to go back to, or
   * null when no sign-in was pending (e.g. a reload of that page).
   */
  completeLogin: () => Promise<{ returnTo: string } | null>
  isAuthenticated: () => boolean
  /** The `sub` of the signed-in user, for analytics; null before sign-in. */
  getSubject: () => string | null
  /**
   * The ID token of this sign-in, which other Twake services (Drive) take in
   * exchange for theirs; null before sign-in or once it expired (a tab open
   * for hours), so that the user signs in again. Kept in memory only.
   */
  getIdToken: () => string | null
  /** The e-mail of the signed-in user; null before sign-in or without one. */
  getEmail: () => string | null
  /**
   * The host of the user's Twake workplace (`workplaceFqdn` claim), where
   * their Drive lives; null before sign-in or without one.
   */
  getWorkplaceFqdn: () => string | null
  logout: () => Promise<void>
  /** Calls back when another tab signs out. Returns the unsubscribe. */
  onSessionEndedElsewhere: (onEnded: () => void) => () => void
}

/** Kept off an ID token about to end: the exchange takes a moment */
const EXPIRY_MARGIN_MS = 60_000

/** When a JWT ends (`exp`, in ms); 0 when it cannot be read. */
function expiresAt(jwt: string): number {
  try {
    const payload = jwt.split('.')[1] ?? ''
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
    const { exp } = JSON.parse(json) as { exp?: unknown }
    return typeof exp === 'number' ? exp * 1000 : 0
  } catch (error) {
    ignoreExpected(error, 'not a JWT, read as expired')
    return 0
  }
}

/**
 * The SSO sign-in of the user, through the shared `@linagora/twake-oidc`
 * package (twake-react-app section 8). It does not renew tokens: when the
 * access token ends, the user signs in again, silently while the SSO session
 * lasts. The Matrix session does not depend on it (DECISION.md D4).
 */
export function createTwakeOidcSession(
  config: AuthConfig,
  /**
   * A popup shows the SSO, then hands over the URL of its callback (`state`
   * given): for `startLoginInPopup`, and every sign-in when `isPopupOnly`.
   */
  signInInPopup: (
    authorize: (state: string) => Promise<string>
  ) => Promise<URL>,
  /** The same in a hidden frame, for `startLoginSilently`. */
  signInInFrame: (
    authorize: (state: string) => Promise<string>
  ) => Promise<URL>,
  /** Inside Twake Space (D39) the page may not leave for the SSO. */
  isPopupOnly = false
): TwakeOidcSession {
  configureAuth(config)
  let subject: string | null = null
  let idToken: string | null = null
  let email: string | null = null
  let workplaceFqdn: string | null = null
  const remember = (
    tokenSet: { id_token?: string },
    userinfo: client.UserInfoResponse
  ): void => {
    subject = userinfo.sub
    idToken = tokenSet.id_token ?? null
    email = typeof userinfo.email === 'string' ? userinfo.email : null
    workplaceFqdn =
      typeof userinfo.workplaceFqdn === 'string' ? userinfo.workplaceFqdn : null
  }
  // An expired ID token is refused by the stack (`invalid token`)
  const freshIdToken = (): string | null =>
    idToken !== null && expiresAt(idToken) > Date.now() + EXPIRY_MARGIN_MS
      ? idToken
      : null

  // The flow of twake-oidc, with the code coming back from a popup or frame
  const loginThrough = async (
    open: (authorize: (state: string) => Promise<string>) => Promise<URL>,
    prompt?: 'none'
  ): Promise<void> => {
    const sso: { configuration?: client.Configuration } = {}
    const verifier = client.randomPKCECodeVerifier()
    let expectedState = ''
    const callback = await open(async state => {
      expectedState = state
      sso.configuration = await client.discovery(
        new URL(config.ssoUrl),
        config.clientId,
        { [client.clockSkew]: 300 }
      )
      return client.buildAuthorizationUrl(sso.configuration, {
        redirect_uri: config.redirectUri,
        scope: config.scope,
        code_challenge: await client.calculatePKCECodeChallenge(verifier),
        code_challenge_method: 'S256',
        state,
        ...(prompt ? { prompt } : {})
      }).href
    })
    const { configuration } = sso
    if (!configuration) throw new Error('The SSO was not discovered')
    const tokenSet = await client.authorizationCodeGrant(
      configuration,
      callback,
      { pkceCodeVerifier: verifier, expectedState }
    )
    const sub = tokenSet.claims()?.sub
    if (!sub) throw new Error('The SSO returned no ID token')
    const userinfo = await client.fetchUserInfo(
      configuration,
      tokenSet.access_token,
      sub
    )
    setTokenSet(tokenSet)
    remember(tokenSet, userinfo)
  }

  return {
    getAuthorizationHeader: () => {
      const token = getAccessToken()
      return Promise.resolve(token ? `Bearer ${token}` : null)
    },
    onUnauthorized: async () => {
      // Nothing to renew with: back to the SSO (a popup needs a click)
      if (!isPopupOnly) await startLogin()
      return false
    },
    startLogin: isPopupOnly ? () => loginThrough(signInInPopup) : startLogin,
    startLoginInPopup: () => loginThrough(signInInPopup),
    startLoginSilently: () => loginThrough(signInInFrame, 'none'),
    completeLogin: async () => {
      const result = await completeLogin()
      if (!result) return null
      remember(result.tokenSet, result.userinfo)
      return { returnTo: result.returnTo }
    },
    isAuthenticated: () => getAccessToken() !== undefined,
    getSubject: () => subject,
    getIdToken: freshIdToken,
    getEmail: () => email,
    getWorkplaceFqdn: () => workplaceFqdn,
    logout: async () => {
      subject = null
      idToken = null
      email = null
      workplaceFqdn = null
      await logOut()
    },
    onSessionEndedElsewhere: onEnded =>
      onSessionEndedElsewhere(() => {
        subject = null
        onEnded()
      })
  }
}
