/** @jest-environment jsdom */
import * as TeamsJsHost from '@/adapters/teams/TeamsJsHost'

import { type AppConfig, loadConfig } from './config'
import { replacePage } from './navigatePage'
import {
  isTeamsWindowClosed,
  relayTeamsWindow,
  signInInTeamsWindow,
  signInWithTeams
} from './teamsTab'

jest.mock('@/adapters/teams/TeamsJsHost', () => ({
  startInTeams: jest.fn(),
  fetchAppId: jest.fn(),
  openSignInWindow: jest.fn(),
  answerSignIn: jest.fn(),
  refuseSignIn: jest.fn()
}))
jest.mock('./config', () => ({
  ...jest.requireActual<object>('./config'),
  loadConfig: jest.fn()
}))
jest.mock('./navigatePage', () => ({ replacePage: jest.fn() }))
const host = jest.mocked(TeamsJsHost)

const HOMESERVER_SSO = 'https://hs.test/_matrix/client/v3/login/sso/redirect'
const TWAKE_SSO = 'https://sso.test/oauth2/authorize?state=teams-1'
const CONFIG = {
  homeserverUrl: 'https://hs.test',
  homeserverServiceUrl: null,
  sso: { url: 'https://sso.test/', clientId: 'chat' }
} as AppConfig

function show(path: string): Promise<boolean> {
  window.history.replaceState(null, '', path)
  return relayTeamsWindow()
}
const startPage = (to: string): string =>
  `/embed/teams-start?${String(new URLSearchParams({ state: 'teams-1', to }))}`

beforeEach(() => {
  window.TEAMS_TAB_ENABLED = 'true'
  jest.mocked(loadConfig).mockResolvedValue(CONFIG)
})

afterEach(() => {
  delete window.TEAMS_TAB_ENABLED
  delete window.TEAMS_APP_IDS
})

describe('the app that opens the window', () => {
  const IN_MANIFEST = '6f1b0c1e-0000-4000-8000-00000000000a'
  const IN_CATALOG = '6f1b0c1e-0000-4000-8000-00000000000b'
  const OF_ANOTHER_APP = '6f1b0c1e-0000-4000-8000-00000000000c'
  const CALLBACK = '/embed/teams-callback?state=teams-1&loginToken=t'

  it.each([startPage(HOMESERVER_SSO), CALLBACK])(
    'gets its own id and nothing else when it is not ours, %s',
    async path => {
      window.TEAMS_APP_IDS = `${IN_MANIFEST} ${IN_CATALOG}`
      host.fetchAppId.mockResolvedValue(OF_ANOTHER_APP)

      expect(await show(path)).toBe(true)
      expect(host.refuseSignIn).toHaveBeenCalledWith(
        `teams-app-refused:${OF_ANOTHER_APP}`
      )
      expect(host.answerSignIn).not.toHaveBeenCalled()
      expect(replacePage).not.toHaveBeenCalled()
    }
  )

  it.each([
    ['the id of the manifest', IN_MANIFEST.toUpperCase()],
    ['the id the catalog gave', IN_CATALOG]
  ])('gets the login token with %s', async (_which, appId) => {
    window.TEAMS_APP_IDS = `${IN_MANIFEST} ${IN_CATALOG}`
    host.fetchAppId.mockResolvedValue(appId)

    expect(await show(CALLBACK)).toBe(true)
    expect(host.answerSignIn).toHaveBeenCalledWith(
      `${window.location.origin}${CALLBACK}`
    )
  })

  it.each([startPage(HOMESERVER_SSO), CALLBACK])(
    'gets nothing when Teams does not name it to a deployment that lists its apps, %s',
    async path => {
      window.TEAMS_APP_IDS = `${IN_MANIFEST} ${IN_CATALOG}`
      host.fetchAppId.mockResolvedValue(null)

      expect(await show(path)).toBe(true)
      expect(host.refuseSignIn).toHaveBeenCalledWith('teams-app-unnamed')
      expect(host.answerSignIn).not.toHaveBeenCalled()
      expect(replacePage).not.toHaveBeenCalled()
    }
  )

  it('is not asked for where the deployment names no app', async () => {
    expect(await show(CALLBACK)).toBe(true)
    expect(host.fetchAppId).not.toHaveBeenCalled()
    expect(host.answerSignIn).toHaveBeenCalledTimes(1)
  })
})

describe('the start page of the window Teams opens', () => {
  it.each([HOMESERVER_SSO, TWAKE_SSO])(
    'goes to the sign-in page the tab names, %s',
    async to => {
      expect(await show(startPage(to))).toBe(true)
      expect(host.startInTeams).toHaveBeenCalledTimes(1)
      expect(replacePage).toHaveBeenCalledWith(to)
    }
  )

  it.each([
    'https://elsewhere.test/',
    'https://hs.test.elsewhere.test/',
    'javascript:alert(1)',
    ''
  ])('goes to no page of another server, %s', async to => {
    expect(await show(startPage(to))).toBe(true)
    expect(replacePage).not.toHaveBeenCalled()
    expect(host.refuseSignIn).toHaveBeenCalledWith('sign-in-rejected')
  })

  it('tells the tab why it failed, and shows no chat in the window', async () => {
    jest.mocked(loadConfig).mockRejectedValue(new Error('config_timeout'))

    expect(await show(startPage(HOMESERVER_SSO))).toBe(true)
    expect(host.refuseSignIn).toHaveBeenCalledWith('config_timeout')
    expect(replacePage).not.toHaveBeenCalled()
  })
})

describe('the start page where no setting names the homeserver', () => {
  const STORE = { ...CONFIG, homeserverServiceUrl: 'https://teams.test' }
  const WITH_CODE = '/embed/teams-start?state=teams-1&code=c'
  const realFetch = global.fetch
  const fetchMock = jest.fn<
    ReturnType<typeof fetch>,
    Parameters<typeof fetch>
  >()

  beforeEach(() => {
    global.fetch = fetchMock
    jest.mocked(loadConfig).mockResolvedValue(STORE)
  })

  afterEach(() => {
    global.fetch = realFetch
  })

  it('goes to the homeserver the service gives for the code of the tab', async () => {
    fetchMock.mockResolvedValue({
      status: 200,
      json: () => Promise.resolve({ base_url: 'https://matrix.acme.example' })
    } as Response)

    expect(await show(WITH_CODE)).toBe(true)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://teams.test/homeserver')
    const shown = new URL(jest.mocked(replacePage).mock.calls[0]?.[0] ?? '')
    expect(shown.origin + shown.pathname).toBe(
      'https://matrix.acme.example/_matrix/client/v3/login/sso/redirect'
    )
    expect(shown.searchParams.get('redirectUrl')).toBe(
      `${window.location.origin}/embed/teams-callback?state=teams-1`
    )
  })

  it('tells the tab that the code has expired', async () => {
    fetchMock.mockResolvedValue({ status: 401 } as Response)

    expect(await show(WITH_CODE)).toBe(true)
    expect(host.refuseSignIn).toHaveBeenCalledWith('teams_homeserver_401')
    expect(replacePage).not.toHaveBeenCalled()
  })

  it('goes to no homeserver by its address, but still to the Twake SSO', async () => {
    expect(await show(startPage(HOMESERVER_SSO))).toBe(true)
    expect(host.refuseSignIn).toHaveBeenCalledWith('sign-in-rejected')
    expect(replacePage).not.toHaveBeenCalled()

    expect(await show(startPage(TWAKE_SSO))).toBe(true)
    expect(replacePage).toHaveBeenCalledWith(TWAKE_SSO)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('takes no code where the settings name the homeserver', async () => {
    jest.mocked(loadConfig).mockResolvedValue(CONFIG)

    expect(await show(WITH_CODE)).toBe(true)
    expect(host.refuseSignIn).toHaveBeenCalledWith('sign-in-rejected')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('the callback page of the window Teams opens', () => {
  it.each([
    '/embed/teams-callback?state=teams-1&loginToken=t',
    '/oidc/callback?state=teams-1&code=c'
  ])('hands its address to Teams and starts no chat, %s', async path => {
    expect(await show(path)).toBe(true)
    expect(host.answerSignIn).toHaveBeenCalledWith(
      `${window.location.origin}${path}`
    )
    expect(replacePage).not.toHaveBeenCalled()
  })
})

describe('the same pages anywhere else', () => {
  it('lead to the chat outside Teams', async () => {
    host.startInTeams.mockRejectedValue(new Error('No Parent window found.'))

    expect(await show(startPage(HOMESERVER_SSO))).toBe(true)
    expect(await show('/embed/teams-callback?state=teams-1')).toBe(true)
    expect(jest.mocked(replacePage).mock.calls).toEqual([['/'], ['/']])
  })

  it('are not there where the deployment has no tab', async () => {
    delete window.TEAMS_TAB_ENABLED

    expect(await show(startPage(HOMESERVER_SSO))).toBe(false)
    expect(await show('/oidc/callback?state=teams-1&code=c')).toBe(false)
    expect(host.startInTeams).not.toHaveBeenCalled()
    expect(host.answerSignIn).not.toHaveBeenCalled()
  })

  it.each(['/', '/callback?state=1&loginToken=t', '/oidc/callback?state=1'])(
    'let the chat start on any other page, %s',
    async path => {
      expect(await show(path)).toBe(false)
    }
  )
})

describe('the sign-in of the tab', () => {
  const answerWith = (answer: (redirect: URL) => string): void => {
    host.openSignInWindow.mockImplementation(url => {
      const to = new URL(new URL(url).searchParams.get('to') ?? '')
      const redirect = new URL(to.searchParams.get('redirectUrl') ?? '')
      return Promise.resolve(answer(redirect))
    })
  }
  const ssoLoginUrl = (redirectUrl: string): string =>
    `${HOMESERVER_SSO}?${String(new URLSearchParams({ redirectUrl }))}`

  it('goes through the window and comes back with the login token', async () => {
    answerWith(redirect => `${redirect.href}&loginToken=mine`)

    const callback = await signInWithTeams(CONFIG, ssoLoginUrl)
    expect(callback.pathname).toBe('/embed/teams-callback')
    expect(callback.searchParams.get('loginToken')).toBe('mine')
  })

  it('opens the window on a start page that goes to the sign-in page', async () => {
    host.openSignInWindow.mockRejectedValue(new Error('CancelledByUser'))
    await expect(signInWithTeams(CONFIG, ssoLoginUrl)).rejects.toThrow()

    const { origin, pathname, search } = new URL(
      host.openSignInWindow.mock.calls[0]?.[0] ?? ''
    )
    expect(origin).toBe(window.location.origin)
    expect(await show(pathname + search)).toBe(true)
    expect(replacePage).toHaveBeenCalledWith(
      expect.stringMatching(/^https:\/\/hs\.test\/_matrix.*teams-callback/)
    )
  })

  it('refuses the answer of another sign-in', async () => {
    answerWith(
      redirect => `${redirect.origin}${redirect.pathname}?state=teams-other`
    )

    await expect(signInWithTeams(CONFIG, ssoLoginUrl)).rejects.toThrow(
      'sign-in-rejected'
    )
  })

  it('gives each sign-in a state of its own', async () => {
    host.openSignInWindow.mockRejectedValue(new Error('CancelledByUser'))
    const states: string[] = []
    const authorize = (state: string): string => {
      states.push(state)
      return TWAKE_SSO
    }
    await expect(signInInTeamsWindow(authorize)).rejects.toThrow()
    await expect(signInInTeamsWindow(authorize)).rejects.toThrow()

    expect(new Set(states).size).toBe(2)
    expect(states.every(state => /^teams-.{16,}/.test(state))).toBe(true)
  })

  it('knows the window the user closed from a failure', () => {
    expect(isTeamsWindowClosed(new Error('CancelledByUser'))).toBe(true)
    expect(isTeamsWindowClosed(new Error('FailedToOpenWindow'))).toBe(false)
  })
})
