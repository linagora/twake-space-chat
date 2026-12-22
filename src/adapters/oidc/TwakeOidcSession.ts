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

import { expected, ignoreExpected } from '@/domain/expected'

export interface TwakeOidcSession {
  getAuthorizationHeader: () => Promise<string | null>
  onUnauthorized: () => Promise<boolean>
  startLogin: () => Promise<void>
  startLoginInPopup: () => Promise<void>
  startLoginSilently: () => Promise<void>
  silentLoginPending: () => Promise<void>
  completeLogin: () => Promise<{ returnTo: string } | null>
  isAuthenticated: () => boolean
  getSubject: () => string | null
  getIdToken: () => string | null
  getEmail: () => string | null
  getWorkplaceFqdn: () => string | null
  logout: () => Promise<void>
  onSessionEndedElsewhere: (onEnded: () => void) => () => void
}

const EXPIRY_MARGIN_MS = 60_000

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

export function createTwakeOidcSession(
  config: AuthConfig,
  signInInPopup: (
    authorize: (state: string) => Promise<string>
  ) => Promise<URL>,
  signInInFrame: (
    authorize: (state: string) => Promise<string>
  ) => Promise<URL>,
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
  const freshIdToken = (): string | null =>
    idToken !== null && expiresAt(idToken) > Date.now() + EXPIRY_MARGIN_MS
      ? idToken
      : null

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

  let silent: Promise<void> | null = null
  const startLoginSilently = (): Promise<void> =>
    (silent ??= loginThrough(signInInFrame, 'none').finally(() => {
      silent = null
    }))

  return {
    getAuthorizationHeader: () => {
      const token = getAccessToken()
      return Promise.resolve(token ? `Bearer ${token}` : null)
    },
    onUnauthorized: async () => {
      if (!isPopupOnly) await startLogin()
      return false
    },
    startLogin: isPopupOnly ? () => loginThrough(signInInPopup) : startLogin,
    startLoginInPopup: () => loginThrough(signInInPopup),
    startLoginSilently,
    silentLoginPending: () =>
      silent?.catch(expected('the caller of the sign-in reports it')) ??
      Promise.resolve(),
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
