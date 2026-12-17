import { botAuthorization } from './botAuthorization'

// 2026-12-17: the side service knows the owner of the bots by the token of
// the Twake SSO, which lives in memory. A deployment without TWAKE_DRIVE_URL
// never signs in at load, so the bots ask for it themselves: once, in the
// hidden frame (prompt=none). No session of the identity provider: no token.
function fakeSso(options: { silentGives?: boolean } = {}): {
  getAuthorizationHeader: jest.Mock<Promise<string | null>, []>
  startLoginSilently: jest.Mock<Promise<void>, []>
} {
  let token: string | null = null
  return {
    getAuthorizationHeader: jest.fn(() =>
      Promise.resolve(token ? `Bearer ${token}` : null)
    ),
    startLoginSilently: jest.fn(() => {
      if (options.silentGives) {
        token = 'sso-token'
        return Promise.resolve()
      }
      return Promise.reject(new Error('login_required'))
    })
  }
}

describe('the token of the Twake SSO the bots ask for', () => {
  it('gives the token it has, without opening a frame', async () => {
    const sso = fakeSso()
    sso.getAuthorizationHeader.mockResolvedValue('Bearer already')

    expect(await botAuthorization(sso)()).toBe('Bearer already')
    expect(sso.startLoginSilently).not.toHaveBeenCalled()
  })

  it('signs in in the hidden frame when there is none, and gives the token', async () => {
    const sso = fakeSso({ silentGives: true })

    expect(await botAuthorization(sso)()).toBe('Bearer sso-token')
    expect(sso.startLoginSilently).toHaveBeenCalledTimes(1)
  })

  it('gives null when the frame got no session, and tries the frame only once', async () => {
    const sso = fakeSso()
    const authorization = botAuthorization(sso)

    expect(await authorization()).toBeNull()
    expect(await authorization()).toBeNull()
    expect(sso.startLoginSilently).toHaveBeenCalledTimes(1)
  })

  it('opens one frame for calls made together', async () => {
    const sso = fakeSso({ silentGives: true })
    const authorization = botAuthorization(sso)

    const answers = await Promise.all([authorization(), authorization()])

    expect(answers).toEqual(['Bearer sso-token', 'Bearer sso-token'])
    expect(sso.startLoginSilently).toHaveBeenCalledTimes(1)
  })

  it('reads the token again after a sign-in by hand (the « Sign in » button)', async () => {
    const sso = fakeSso()
    const authorization = botAuthorization(sso)
    expect(await authorization()).toBeNull()

    sso.getAuthorizationHeader.mockResolvedValue('Bearer by-popup')

    expect(await authorization()).toBe('Bearer by-popup')
  })
})
