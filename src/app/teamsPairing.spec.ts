/** @jest-environment jsdom */
import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'
import * as TeamsJsHost from '@/adapters/teams/TeamsJsHost'
import { InMemoryPushPusher } from '@/test/fakes/InMemoryPush'

import { type AppConfig } from './config'
import { type MatrixServices } from './matrixSession'
import { pairWithTeams, startTeamsTab, unpairFromTeams } from './teamsTab'

jest.mock('@/adapters/teams/TeamsJsHost', () => ({
  fetchOpening: jest.fn(),
  fetchTeamsToken: jest.fn()
}))
const { fetchOpening, fetchTeamsToken } = jest.mocked(TeamsJsHost)

const CONFIG = {
  teamsNotificationServiceUrl: 'https://teams.test'
} as AppConfig
const ALICE = {
  userId: '@alice:hs.test',
  accessToken: 'session-token'
} as MatrixCredentials
const ownParent = window.parent
const realFetch = globalThis.fetch
const fetchMock = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()

let pushPusher: InMemoryPushPusher
const matrix = (): Pick<MatrixServices, 'session' | 'pushPusher'> => ({
  session: {
    getOpenIdToken: () => Promise.resolve({ access_token: 'openid-token' })
  } as MatrixServices['session'],
  pushPusher
})

function showIn(parent: object): Promise<void> {
  Object.defineProperty(window, 'parent', { value: parent, configurable: true })
  window.history.replaceState(null, '', '/?teams')
  return startTeamsTab()
}

beforeEach(() => {
  window.TEAMS_TAB_ENABLED = 'true'
  localStorage.clear()
  sessionStorage.clear()
  pushPusher = new InMemoryPushPusher()
  globalThis.fetch = fetchMock
  fetchMock.mockResolvedValue({
    status: 201,
    json: () =>
      Promise.resolve({
        app_id: 'teams.activity',
        pushkey: 'random',
        data: { url: 'https://teams.test/push' }
      })
  } as Response)
  fetchOpening.mockResolvedValue({ subPageId: null, language: null })
  fetchTeamsToken.mockResolvedValue('teams-token')
})

afterEach(() => {
  delete window.TEAMS_TAB_ENABLED
  globalThis.fetch = realFetch
  Object.defineProperty(window, 'parent', {
    value: ownParent,
    configurable: true
  })
})

describe('the pairing of the tab with Teams', () => {
  it('sets the pusher once, from the tokens of the user, never of the session', async () => {
    await showIn({})
    await pairWithTeams(CONFIG, ALICE, matrix())
    await pairWithTeams(CONFIG, ALICE, matrix())

    expect([...pushPusher.teamsPushers.keys()]).toEqual(['random'])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const sent = JSON.stringify(fetchMock.mock.calls)
    expect(sent).toContain('openid-token')
    expect(sent).not.toContain('session-token')
  })

  it('pairs each account of Teams with the same Matrix account', async () => {
    await showIn({})
    for (const account of ['tenant/alice', 'other-tenant/alice']) {
      const teamsTenant = { account, isServed: true, signInCode: null }
      await pairWithTeams({ ...CONFIG, teamsTenant }, ALICE, matrix())
    }

    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('leaves the chat alone when the service refuses, and logs no token', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(jest.fn())
    fetchMock.mockResolvedValue({ status: 401 } as Response)

    await showIn({})
    await pairWithTeams(CONFIG, ALICE, matrix())

    expect(pushPusher.teamsPushers.size).toBe(0)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0])).not.toContain('-token')
  })

  it.each([
    ['outside Teams', window, CONFIG, ALICE],
    [
      'without a service',
      {},
      { ...CONFIG, teamsNotificationServiceUrl: null },
      ALICE
    ],
    ['for a watched bot', {}, CONFIG, { ...ALICE, isSupervised: true }]
  ])('pairs nothing %s', async (_when, parent, config, account) => {
    await showIn(parent)
    await pairWithTeams(config, account, matrix())

    expect(fetchTeamsToken).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('ends at sign-out, so the next sign-in pairs again', async () => {
    await showIn({})
    await pairWithTeams(CONFIG, ALICE, matrix())
    fetchMock.mockClear()

    fetchMock.mockResolvedValue({ ok: true } as Response)
    await unpairFromTeams(CONFIG, ALICE.userId)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://teams.test/pairings',
      expect.objectContaining({
        method: 'DELETE',
        body: JSON.stringify({ pushkey: 'random' })
      })
    )

    await unpairFromTeams(CONFIG, ALICE.userId)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('forgets the pairing even when the service does not answer', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(jest.fn())
    await showIn({})
    await pairWithTeams(CONFIG, ALICE, matrix())

    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    await unpairFromTeams(CONFIG, ALICE.userId)

    expect(warn).toHaveBeenCalledTimes(1)
    expect(localStorage).toHaveLength(0)
  })
})
