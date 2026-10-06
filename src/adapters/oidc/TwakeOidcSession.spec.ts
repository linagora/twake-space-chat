import * as oidc from '@linagora/twake-oidc'

import { createTwakeOidcSession } from './TwakeOidcSession'

// The package talks to the SSO and to `window`: it is the boundary
jest.mock('@linagora/twake-oidc', () => ({
  configureAuth: jest.fn(),
  startLogin: jest.fn(),
  completeLogin: jest.fn(),
  getAccessToken: jest.fn(),
  logOut: jest.fn(),
  onSessionEndedElsewhere: jest.fn()
}))

const mocked = jest.mocked(oidc)

const CONFIG = {
  ssoUrl: 'https://sso.twake.app',
  clientId: 'twake-chat',
  scope: 'openid',
  redirectUri: 'https://chat.twake.app/callback',
  postLogoutRedirectUri: 'https://chat.twake.app/',
  apiUrl: 'https://tom.twake.app'
}

const makeLoginResult = (
  sub: string,
  returnTo: string
): NonNullable<Awaited<ReturnType<typeof oidc.completeLogin>>> => ({
  tokenSet: {} as never,
  userinfo: { sub },
  returnTo
})

describe('createTwakeOidcSession', () => {
  it('configures the package with the given settings', () => {
    createTwakeOidcSession(CONFIG)

    expect(mocked.configureAuth).toHaveBeenCalledWith(CONFIG)
  })

  it('gives the access token as a bearer header, null when signed out', async () => {
    const session = createTwakeOidcSession(CONFIG)
    mocked.getAccessToken.mockReturnValueOnce('tok-1')
    mocked.getAccessToken.mockReturnValueOnce(undefined)

    expect(await session.getAuthorizationHeader()).toBe('Bearer tok-1')
    expect(await session.getAuthorizationHeader()).toBe(null)
  })

  it('knows whether a session is held in this tab', () => {
    const session = createTwakeOidcSession(CONFIG)
    mocked.getAccessToken.mockReturnValueOnce('tok-1')

    expect(session.isAuthenticated()).toBe(true)
    expect(session.isAuthenticated()).toBe(false)
  })

  it('keeps the subject and the return path once the sign-in completes', async () => {
    const session = createTwakeOidcSession(CONFIG)
    mocked.completeLogin.mockResolvedValueOnce(
      makeLoginResult('alice-sub', '/rooms/!a')
    )

    const result = await session.completeLogin()

    expect(result).toEqual({ returnTo: '/rooms/!a' })
    expect(session.getSubject()).toBe('alice-sub')
  })

  it('has no subject and no return path when no sign-in was pending', async () => {
    const session = createTwakeOidcSession(CONFIG)
    mocked.completeLogin.mockResolvedValueOnce(null)

    expect(await session.completeLogin()).toBe(null)
    expect(session.getSubject()).toBe(null)
  })

  it('goes back to the SSO on a 401: there is nothing to renew with', async () => {
    const session = createTwakeOidcSession(CONFIG)

    expect(await session.onUnauthorized()).toBe(false)
    expect(mocked.startLogin).toHaveBeenCalledTimes(1)
  })

  it('forgets the subject when another tab signs out', async () => {
    const session = createTwakeOidcSession(CONFIG)
    mocked.completeLogin.mockResolvedValueOnce(
      makeLoginResult('alice-sub', '/')
    )
    let endedElsewhere: () => void = () => undefined
    mocked.onSessionEndedElsewhere.mockImplementation(onEnded => {
      endedElsewhere = onEnded
      return () => undefined
    })
    const onEnded = jest.fn()
    session.onSessionEndedElsewhere(onEnded)
    await session.completeLogin()

    endedElsewhere()

    expect(session.getSubject()).toBe(null)
    expect(onEnded).toHaveBeenCalledTimes(1)
  })

  it('forgets the subject on logout', async () => {
    const session = createTwakeOidcSession(CONFIG)
    mocked.completeLogin.mockResolvedValueOnce(
      makeLoginResult('alice-sub', '/')
    )
    await session.completeLogin()

    await session.logout()

    expect(session.getSubject()).toBe(null)
    expect(mocked.logOut).toHaveBeenCalledTimes(1)
  })
})
