/** @jest-environment jsdom */
import * as TeamsJsHost from '@/adapters/teams/TeamsJsHost'

import { type AppConfig } from './config'
import { signInWithTeams, startTeamsTab, withTeamsTenant } from './teamsTab'

jest.mock('@/adapters/teams/TeamsJsHost', () => ({
  fetchOpening: jest.fn(),
  fetchTeamsToken: jest.fn(),
  openSignInWindow: jest.fn()
}))
const { fetchOpening, fetchTeamsToken, openSignInWindow } =
  jest.mocked(TeamsJsHost)

const SERVICE = 'https://teams.test'
const DEFAULT = 'https://default.test'
const ACME = 'https://matrix.acme.example'
const OTHER = 'https://matrix.other.example'
const CONFIG = {
  homeserverUrl: DEFAULT,
  ssoIdpId: 'oidc-default',
  homeserverServiceUrl: SERVICE,
  teamsTenant: null
} as AppConfig
const MINUTE_MS = 60_000

const tokenOf = (claims: object): string =>
  `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`
const CLAIRE = tokenOf({ tid: 'acme', oid: 'claire' })
const PAUL = tokenOf({ tid: 'acme', oid: 'paul' })

const ownParent = window.parent
const realFetch = globalThis.fetch
const fetchMock = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
const warn = jest.fn()

function answer(status: number, body: unknown): void {
  fetchMock.mockResolvedValue({
    status,
    json: () => Promise.resolve(body)
  } as Response)
}

const found = (code: string, homeserver = ACME): void => {
  answer(200, {
    base_url: homeserver,
    server_name: 'acme.example',
    sign_in_code: code
  })
}

function openTab(): Promise<void> {
  Object.defineProperty(window, 'parent', { value: {}, configurable: true })
  window.history.replaceState(null, '', '/?teams')
  return startTeamsTab()
}

beforeEach(async () => {
  window.TEAMS_TAB_ENABLED = 'true'
  globalThis.fetch = fetchMock
  jest.spyOn(console, 'warn').mockImplementation(warn)
  fetchOpening.mockResolvedValue({ subPageId: null, language: null })
  fetchTeamsToken.mockResolvedValue(CLAIRE)
  await openTab()
})

afterEach(() => {
  jest.useRealTimers()
  localStorage.clear()
  sessionStorage.clear()
  delete window.TEAMS_TAB_ENABLED
  globalThis.fetch = realFetch
  Object.defineProperty(window, 'parent', {
    value: ownParent,
    configurable: true
  })
})

describe('the homeserver of the tab', () => {
  it('is the one of the tenant, without the provider of another homeserver', async () => {
    found('code')

    expect(await withTeamsTenant(CONFIG)).toMatchObject({
      homeserverUrl: ACME,
      ssoIdpId: undefined,
      teamsTenant: {
        account: 'acme/claire',
        isServed: true,
        signInCode: { value: 'code' }
      }
    })
  })

  it('is the one the settings name, and nobody is asked', async () => {
    const named = { ...CONFIG, homeserverServiceUrl: null }

    expect(await withTeamsTenant(named)).toBe(named)
    expect(fetchTeamsToken).not.toHaveBeenCalled()
  })

  it('is none outside Teams, where no tenant names one', async () => {
    sessionStorage.clear()

    expect((await withTeamsTenant(CONFIG)).teamsTenant).toEqual({
      account: null,
      isServed: false,
      signInCode: null
    })
    expect(fetchTeamsToken).not.toHaveBeenCalled()
  })

  it('is none for a tenant the service does not know', async () => {
    answer(404, { error: 'tenant_not_served' })

    expect((await withTeamsTenant(CONFIG)).teamsTenant).toEqual({
      account: 'acme/claire',
      isServed: false,
      signInCode: null
    })
  })

  it.each([
    ['refuses', () => Promise.reject(new Error('CancelledByUser'))],
    ['names no person', () => Promise.resolve(tokenOf({ tid: 'acme' }))]
  ])(
    'is none when Teams %s, and the service is not asked',
    async (_, teams) => {
      fetchTeamsToken.mockImplementation(teams)

      expect((await withTeamsTenant(CONFIG)).teamsTenant).toEqual({
        account: null,
        isServed: false,
        signInCode: null
      })
      expect(fetchMock).not.toHaveBeenCalled()
    }
  )

  it('leaves a minute to the consent Teams asks for', async () => {
    jest.useFakeTimers()
    fetchTeamsToken.mockReturnValue(new Promise(() => undefined))
    const settled = jest.fn()
    void withTeamsTenant(CONFIG).then(settled)

    await jest.advanceTimersByTimeAsync(MINUTE_MS - 1)
    expect(settled).not.toHaveBeenCalled()
    await jest.advanceTimersByTimeAsync(1)
    expect(settled).toHaveBeenCalledWith(
      expect.objectContaining({
        teamsTenant: expect.objectContaining({ account: null }) as unknown
      })
    )
  })
})

describe('when the service does not answer', () => {
  it('the tab opens on the homeserver of its last start', async () => {
    found('code')
    await withTeamsTenant(CONFIG)
    answer(503, null)

    expect(await withTeamsTenant(CONFIG)).toMatchObject({
      homeserverUrl: ACME,
      teamsTenant: { isServed: true, signInCode: null }
    })
  })

  it.each([
    ['of a first start', () => undefined],
    [
      'of another person of the tenant',
      async () => {
        found('code')
        fetchTeamsToken.mockResolvedValueOnce(PAUL)
        await withTeamsTenant(CONFIG)
      }
    ],
    [
      'of a tenant that left',
      async () => {
        found('code')
        await withTeamsTenant(CONFIG)
        answer(404, { error: 'tenant_not_served' })
        await withTeamsTenant(CONFIG)
      }
    ]
  ])('the tab %s fails rather than guess', async (_which, before) => {
    await before()
    answer(503, null)

    await expect(withTeamsTenant(CONFIG)).rejects.toThrow(
      'teams_homeserver_503'
    )
  })
})

describe('the sign-in on the homeserver of a tenant', () => {
  const neverAsked = (): string => {
    throw new Error('the page of the window knows the address, not the tab')
  }

  function answerSignIn(): URL[] {
    const opened: URL[] = []
    openSignInWindow.mockImplementation(url => {
      const start = new URL(url)
      opened.push(start)
      const state = start.searchParams.get('state') ?? ''
      return Promise.resolve(
        `${start.origin}/embed/teams-callback?state=${state}&loginToken=mine`
      )
    })
    return opened
  }

  it('gives the window the code of the service, never an address', async () => {
    const opened = answerSignIn()
    found('code')
    const config = await withTeamsTenant(CONFIG)

    const callback = await signInWithTeams(config, neverAsked)
    expect(callback.searchParams.get('loginToken')).toBe('mine')
    expect([...(opened[0]?.searchParams.keys() ?? [])]).toEqual([
      'state',
      'code'
    ])
    expect(opened[0]?.searchParams.get('code')).toBe('code')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('asks for another code before the first expires', async () => {
    jest.useFakeTimers()
    const opened = answerSignIn()
    found('first')
    const config = await withTeamsTenant(CONFIG)
    found('second')

    jest.advanceTimersByTime(8 * MINUTE_MS)
    await signInWithTeams(config, neverAsked)
    jest.advanceTimersByTime(MINUTE_MS)
    await signInWithTeams(config, neverAsked)
    expect(opened.map(url => url.searchParams.get('code'))).toEqual([
      'first',
      'second'
    ])
  })

  it('opens no window on another homeserver than the one of the tab', async () => {
    jest.useFakeTimers()
    found('code')
    const config = await withTeamsTenant(CONFIG)
    found('other', OTHER)

    jest.advanceTimersByTime(10 * MINUTE_MS)
    await expect(signInWithTeams(config, neverAsked)).rejects.toThrow(
      'sign-in-rejected'
    )
    expect(openSignInWindow).not.toHaveBeenCalled()
  })
})
