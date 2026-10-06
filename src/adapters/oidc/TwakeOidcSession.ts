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
      return { returnTo: result.returnTo }
    },
    isAuthenticated: () => getAccessToken() !== undefined,
    getSubject: () => subject,
    logout: async () => {
      subject = null
      await logOut()
    },
    onSessionEndedElsewhere: onEnded =>
      onSessionEndedElsewhere(() => {
        subject = null
        onEnded()
      })
  }
}
