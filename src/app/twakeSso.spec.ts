import { type TwakeOidcSession } from '@/adapters/oidc/TwakeOidcSession'

import { type AppConfig } from './config'
import { signInTwakeSso, twakeSsoAsked } from './twakeSso'

const sso = {
  isAuthenticated: jest.fn(() => false),
  startLogin: jest.fn(() => Promise.resolve()),
  startLoginSilently: jest.fn(() => Promise.resolve())
}
const created = jest.fn()
jest.mock('@/adapters/oidc/TwakeOidcSession', () => ({
  createTwakeOidcSession: (...args: unknown[]): Partial<TwakeOidcSession> => {
    created(...args)
    return sso
  }
}))
jest.mock('./teamsTab', () => ({
  isTeamsTab: jest.fn(),
  isHosted: jest.fn(),
  signInInTeamsWindow: jest.fn()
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

  it('stays on the page while the session of the identity provider lasts', async () => {
    sso.startLoginSilently.mockResolvedValue()

    const leave = signInTwakeSso(CONFIG)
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

  it('holds the accounts until the hidden frame answered', async () => {
    let answer = (): void => undefined
    sso.startLoginSilently.mockReturnValue(
      new Promise<void>(resolve => {
        answer = resolve
      })
    )
    signInTwakeSso(CONFIG)
    let isAsked = false
    const asked = (async (): Promise<void> => {
      await twakeSsoAsked()
      isAsked = true
    })()

    await Promise.resolve()
    expect(isAsked).toBe(false)
    answer()
    await asked
    expect(isAsked).toBe(true)
  })

  it('leaves after 3 s when the SSO does not answer at all', async () => {
    jest.useFakeTimers()
    sso.startLoginSilently.mockReturnValue(new Promise<void>(jest.fn()))

    const left = signInTwakeSso(CONFIG)()
    await jest.advanceTimersByTimeAsync(3_000)
    expect(await left).toBe(true)
    jest.useRealTimers()
  })

  it('in the tab of Teams, asks nothing at the start and signs in by the window of Teams, never on the page', async () => {
    jest.resetModules()
    const teamsTab = jest.mocked(await import('./teamsTab'))
    teamsTab.isHosted.mockReturnValue(true)
    teamsTab.isTeamsTab.mockReturnValue(true)
    const inTab = await import('./twakeSso')

    expect(await inTab.signInTwakeSso(CONFIG)()).toBe(false)

    expect(sso.startLoginSilently).not.toHaveBeenCalled()
    expect(created).toHaveBeenCalledWith(
      expect.anything(),
      teamsTab.signInInTeamsWindow,
      expect.any(Function),
      true
    )
  })
})
