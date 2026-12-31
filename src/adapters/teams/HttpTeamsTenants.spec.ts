import { answer } from '@/test/http'

import {
  fetchSignInHomeserver,
  fetchTenantHomeserver
} from './HttpTeamsTenants'

const SERVICE = 'https://teams.test'
const FOUND = {
  base_url: 'https://matrix.acme.example/',
  server_name: 'acme.example',
  sign_in_code: 'code'
}

const realFetch = global.fetch
const fetchMock = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()

const expectSent = (body: object): void => {
  expect(fetchMock).toHaveBeenCalledWith(
    'https://teams.test/homeserver',
    expect.objectContaining({ body: JSON.stringify(body) })
  )
}

beforeEach(() => {
  global.fetch = fetchMock
})

afterEach(() => {
  global.fetch = realFetch
})

describe('the homeserver of a tenant', () => {
  it('comes with the code of the sign-in window, against the token of Teams', async () => {
    fetchMock.mockResolvedValue(answer(200, FOUND))

    expect(await fetchTenantHomeserver(SERVICE, 'teams-token')).toEqual({
      homeserverUrl: 'https://matrix.acme.example',
      signInCode: 'code'
    })
    expectSent({ teams_token: 'teams-token' })
  })

  it('is none when the service does not know the tenant', async () => {
    fetchMock.mockResolvedValue(answer(404, { error: 'tenant_not_served' }))

    expect(await fetchTenantHomeserver(SERVICE, 'teams-token')).toBe(null)
  })

  it.each([401, 403, 404, 503])(
    'is a failure, not an unknown tenant, on an empty %d',
    async status => {
      fetchMock.mockResolvedValue(new Response(null, { status }))

      await expect(
        fetchTenantHomeserver(SERVICE, 'teams-token')
      ).rejects.toThrow(`teams_homeserver_${String(status)}`)
    }
  )

  it.each([
    ['without an address', { ...FOUND, base_url: undefined }],
    ['with an address in clear', { ...FOUND, base_url: 'http://hs.test' }],
    ['with a script', { ...FOUND, base_url: 'javascript:alert(1)' }],
    ['that is no object', 'found']
  ])('refuses an answer %s', async (_what, body) => {
    fetchMock.mockResolvedValue(answer(200, body))

    await expect(fetchTenantHomeserver(SERVICE, 'teams-token')).rejects.toThrow(
      'teams_homeserver_unreadable'
    )
  })
})

describe('the homeserver behind the code of a sign-in window', () => {
  it('is the one of the tab that got the code', async () => {
    fetchMock.mockResolvedValue(
      answer(200, { ...FOUND, sign_in_code: undefined })
    )

    expect(await fetchSignInHomeserver(SERVICE, 'code')).toBe(
      'https://matrix.acme.example'
    )
    expectSent({ sign_in_code: 'code' })
  })

  it('is refused once the code has expired', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }))

    await expect(fetchSignInHomeserver(SERVICE, 'code')).rejects.toThrow(
      'teams_homeserver_401'
    )
  })
})
