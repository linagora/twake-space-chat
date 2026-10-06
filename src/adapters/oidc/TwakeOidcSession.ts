import {
  completeLogin,
  configureAuth,
  getAccessToken,
  logOut,
  onSessionEndedElsewhere,
  startLogin,
  type AuthConfig
} from '@linagora/twake-oidc'

import { type AuthSession } from '@/application/ports/AuthSession'

export interface TwakeOidcSession extends AuthSession {
  /** Sends the user to the SSO; they come back on the redirect URI. */
  startLogin: () => Promise<void>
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
   * exchange for theirs; null before sign-in. Kept in memory only.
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

/**
 * The SSO sign-in of the user, through the shared `@linagora/twake-oidc`
 * package (twake-react-app section 8). It does not renew tokens: when the
 * access token ends, the user signs in again, silently while the SSO session
 * lasts. The Matrix session does not depend on it (DECISION.md D4).
 */
export function createTwakeOidcSession(config: AuthConfig): TwakeOidcSession {
  configureAuth(config)
  let subject: string | null = null
  let idToken: string | null = null
  let email: string | null = null
  let workplaceFqdn: string | null = null

  return {
    getAuthorizationHeader: () => {
      const token = getAccessToken()
      return Promise.resolve(token ? `Bearer ${token}` : null)
    },
    onUnauthorized: async () => {
      // Nothing to renew with: back to the SSO
      await startLogin()
      return false
    },
    startLogin,
    completeLogin: async () => {
      const result = await completeLogin()
      if (!result) return null
      subject = result.userinfo.sub
      idToken = result.tokenSet.id_token ?? null
      email =
        typeof result.userinfo.email === 'string' ? result.userinfo.email : null
      workplaceFqdn =
        typeof result.userinfo.workplaceFqdn === 'string'
          ? result.userinfo.workplaceFqdn
          : null
      return { returnTo: result.returnTo }
    },
    isAuthenticated: () => getAccessToken() !== undefined,
    getSubject: () => subject,
    getIdToken: () => idToken,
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
