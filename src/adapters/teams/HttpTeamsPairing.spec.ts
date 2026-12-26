import { answer } from '@/test/http'

import { endTeamsPairing, HttpTeamsPairing } from './HttpTeamsPairing'

const realFetch = global.fetch
const fetchMock = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()

const pairing = new HttpTeamsPairing('https://teams.test', {
  fetchTeamsToken: () => Promise.resolve('teams-token'),
  fetchOpenIdToken: () => Promise.resolve('openid-token')
})

const PUSHER = {
  app_id: 'teams.activity',
  pushkey: 'random',
  data: { url: 'https://teams.test/_matrix/push/v1/notify' }
}

beforeEach(() => {
  global.fetch = fetchMock
})

afterEach(() => {
  global.fetch = realFetch
})

describe('HttpTeamsPairing', () => {
  it('trades the two tokens of the user for a pusher', async () => {
    fetchMock.mockResolvedValue(answer(201, PUSHER))

    expect(await pairing.pair()).toEqual({
      appId: 'teams.activity',
      pushkey: 'random',
      data: { url: 'https://teams.test/_matrix/push/v1/notify' }
    })
    expect(fetchMock).toHaveBeenCalledWith(
      'https://teams.test/pairings',
      expect.objectContaining({
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          teams_token: 'teams-token',
          openid_token: 'openid-token'
        })
      })
    )
  })

  it.each([401, 403, 503])('fails on an answer %d', async status => {
    fetchMock.mockResolvedValue(new Response(null, { status }))

    await expect(pairing.pair()).rejects.toThrow(
      `teams_pairing_${String(status)}`
    )
  })

  it.each([
    ['without a key', { ...PUSHER, pushkey: undefined }],
    ['without an address', { ...PUSHER, data: {} }],
    ['that is no pusher', 'paired']
  ])('refuses an answer %s', async (_what, body) => {
    fetchMock.mockResolvedValue(answer(201, body))

    await expect(pairing.pair()).rejects.toThrow('teams_pairing_unreadable')
  })
})

describe('endTeamsPairing', () => {
  it('names the pairing by its key, in a request that outlives the page', async () => {
    fetchMock.mockResolvedValue(answer(204))

    await endTeamsPairing('https://teams.test', 'random')

    expect(fetchMock).toHaveBeenCalledWith('https://teams.test/pairings', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pushkey: 'random' }),
      keepalive: true
    })
  })

  it('fails when the service does not end it', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 503 }))

    await expect(
      endTeamsPairing('https://teams.test', 'random')
    ).rejects.toThrow('teams_unpairing_503')
  })
})
