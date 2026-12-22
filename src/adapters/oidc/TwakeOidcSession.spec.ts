import * as client from 'openid-client'

import * as oidc from '@linagora/twake-oidc'

import { createTwakeOidcSession } from './TwakeOidcSession'

jest.mock('@linagora/twake-oidc', () => ({
  configureAuth: jest.fn(),
  startLogin: jest.fn(),
  completeLogin: jest.fn(),
  getAccessToken: jest.fn(),
  logOut: jest.fn(),
  onSessionEndedElsewhere: jest.fn()
}))

jest.mock('openid-client', () => ({
  ...jest.requireActual<object>('openid-client'),
  discovery: jest.fn()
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

const popup = jest.fn<Promise<URL>, [unknown]>()
const frame = jest.fn<Promise<URL>, [(state: string) => Promise<string>]>()

const makeLoginResult = (
  sub: string,
  returnTo: string
): NonNullable<Awaited<ReturnType<typeof oidc.completeLogin>>> => ({
  tokenSet: {} as never,
  userinfo: { sub },
  returnTo
})

const makeIdToken = (exp: number): string =>
  `h.${btoa(JSON.stringify({ exp })).replace(/=+$/, '')}.s`

describe('createTwakeOidcSession', () => {
  it('gives the ID token until it expires, then none: the user signs in again', async () => {
    const session = createTwakeOidcSession(CONFIG, popup, frame)
    const now = Date.now()
    const idToken = makeIdToken(Math.floor(now / 1000) + 3600)
    mocked.completeLogin.mockResolvedValueOnce({
      ...makeLoginResult('alice-sub', '/'),
      tokenSet: { id_token: idToken } as never
    })
    await session.completeLogin()
    const spy = jest.spyOn(Date, 'now')

    spy.mockReturnValue(now)
    expect(session.getIdToken()).toBe(idToken)
    spy.mockReturnValue(now + 3600_000)
    expect(session.getIdToken()).toBe(null)
    spy.mockRestore()
  })

  it('opens one silent frame for concurrent calls, and tries again after a failure', async () => {
    const session = createTwakeOidcSession(CONFIG, popup, frame)
    frame.mockReset()
    let fail: (error: Error) => void = () => undefined
    frame.mockReturnValueOnce(
      new Promise<URL>((_resolve, reject) => {
        fail = reject
      })
    )

    const first = session.startLoginSilently()
    const second = session.startLoginSilently()
    expect(frame).toHaveBeenCalledTimes(1)
    fail(new Error('login_required'))
    await expect(first).rejects.toThrow('login_required')
    await expect(second).rejects.toThrow('login_required')

    frame.mockRejectedValueOnce(new Error('login_required'))
    await expect(session.startLoginSilently()).rejects.toThrow()
    expect(frame).toHaveBeenCalledTimes(2)
  })

  it('configures the package with the given settings', () => {
    createTwakeOidcSession(CONFIG, popup, frame)

    expect(mocked.configureAuth).toHaveBeenCalledWith(CONFIG)
  })

  it('gives the access token as a bearer header, null when signed out', async () => {
    const session = createTwakeOidcSession(CONFIG, popup, frame)
    mocked.getAccessToken.mockReturnValueOnce('tok-1')
    mocked.getAccessToken.mockReturnValueOnce(undefined)

    expect(await session.getAuthorizationHeader()).toBe('Bearer tok-1')
    expect(await session.getAuthorizationHeader()).toBe(null)
  })

  it('knows whether a session is held in this tab', () => {
    const session = createTwakeOidcSession(CONFIG, popup, frame)
    mocked.getAccessToken.mockReturnValueOnce('tok-1')

    expect(session.isAuthenticated()).toBe(true)
    expect(session.isAuthenticated()).toBe(false)
  })

  it('keeps the subject and the return path once the sign-in completes', async () => {
    const session = createTwakeOidcSession(CONFIG, popup, frame)
    mocked.completeLogin.mockResolvedValueOnce(
      makeLoginResult('alice-sub', '/rooms/!a')
    )

    const result = await session.completeLogin()

    expect(result).toEqual({ returnTo: '/rooms/!a' })
    expect(session.getSubject()).toBe('alice-sub')
  })

  it('has no subject and no return path when no sign-in was pending', async () => {
    const session = createTwakeOidcSession(CONFIG, popup, frame)
    mocked.completeLogin.mockResolvedValueOnce(null)

    expect(await session.completeLogin()).toBe(null)
    expect(session.getSubject()).toBe(null)
  })

  it('goes back to the SSO on a 401: there is nothing to renew with', async () => {
    const session = createTwakeOidcSession(CONFIG, popup, frame)

    expect(await session.onUnauthorized()).toBe(false)
    expect(mocked.startLogin).toHaveBeenCalledTimes(1)
  })

  it('forgets the subject when another tab signs out', async () => {
    const session = createTwakeOidcSession(CONFIG, popup, frame)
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
    const session = createTwakeOidcSession(CONFIG, popup, frame)
    mocked.completeLogin.mockResolvedValueOnce(
      makeLoginResult('alice-sub', '/')
    )
    await session.completeLogin()

    await session.logout()

    expect(session.getSubject()).toBe(null)
    expect(mocked.logOut).toHaveBeenCalledTimes(1)
  })

  it('leaves for the SSO on startLogin, and opens a popup on startLoginInPopup', async () => {
    const session = createTwakeOidcSession(CONFIG, popup, frame)

    await session.startLogin()
    expect(mocked.startLogin).toHaveBeenCalledTimes(1)
    expect(popup).not.toHaveBeenCalled()

    popup.mockRejectedValueOnce(new Error('popup_blocked'))
    await expect(session.startLoginInPopup()).rejects.toThrow('popup_blocked')
    expect(popup).toHaveBeenCalledTimes(1)
    expect(mocked.startLogin).toHaveBeenCalledTimes(1)
  })

  it('asks the SSO in a hidden frame without a prompt, and never leaves the page', async () => {
    jest.mocked(client.discovery).mockResolvedValueOnce(
      new client.Configuration(
        {
          issuer: CONFIG.ssoUrl,
          authorization_endpoint: `${CONFIG.ssoUrl}/authorize`
        },
        CONFIG.clientId
      )
    )
    const session = createTwakeOidcSession(CONFIG, popup, frame)
    const asked: URL[] = []
    frame.mockImplementationOnce(async authorize => {
      asked.push(new URL(await authorize('embed-1')))
      throw new Error('no answer from the SSO')
    })

    await expect(session.startLoginSilently()).rejects.toThrow('no answer')

    expect(asked[0]?.searchParams.get('prompt')).toBe('none')
    expect(asked[0]?.searchParams.get('state')).toBe('embed-1')
    expect(mocked.startLogin).not.toHaveBeenCalled()
  })
})
