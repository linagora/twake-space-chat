import { type TwakeOidcSession } from '@/adapters/oidc/TwakeOidcSession'

import { type AppConfig } from './config'
import { signInTwakeSso } from './twakeSso'

const sso = {
  isAuthenticated: jest.fn(() => false),
  startLogin: jest.fn(() => Promise.resolve()),
  startLoginSilently: jest.fn(() => Promise.resolve())
}
jest.mock('@/adapters/oidc/TwakeOidcSession', () => ({
  createTwakeOidcSession: (): Partial<TwakeOidcSession> => sso
}))

const CONFIG = {
  sso: { url: 'https://sso.twake.test', clientId: 'chat' },
  twakeDriveUrl: 'https://{workplaceFqdn}.twake.test'
} as AppConfig

describe('the sign-in of the Twake SSO for the platform bar (D64)', () => {
  beforeEach(() => {
    const stored = new Map<string, string>()
    Object.assign(globalThis, {
      window: {
        location: { origin: 'https://chat.twake.test', pathname: '/' }
      },
      sessionStorage: {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => stored.set(key, value)
      }
    })
    sso.isAuthenticated.mockReturnValue(false)
    sso.startLogin.mockResolvedValue()
    sso.startLoginSilently.mockClear()
  })

  // #933: leaving for the SSO loaded the page, config.json, the splash
  // animation and the discovery of the SSO twice
  it('stays on the page while the session of the identity provider lasts', async () => {
    sso.startLoginSilently.mockResolvedValue()

    const leave = signInTwakeSso(CONFIG)
    // The frame starts at once, beside the Matrix accounts
    expect(sso.startLoginSilently).toHaveBeenCalledTimes(1)
    expect(await leave()).toBe(false)
    expect(sso.startLogin).not.toHaveBeenCalled()
  })

  it('leaves for the SSO, once in the tab, when the hidden frame gets no session', async () => {
    sso.startLoginSilently.mockRejectedValue(new Error('login_required'))

    expect(await signInTwakeSso(CONFIG)()).toBe(true)
    expect(sso.startLogin).toHaveBeenCalledTimes(1)
    expect(await signInTwakeSso(CONFIG)()).toBe(false)
    expect(sso.startLogin).toHaveBeenCalledTimes(1)
  })
})
