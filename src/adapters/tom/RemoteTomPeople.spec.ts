import { answer } from '@/test/http'

import { RemoteTomPeople } from './RemoteTomPeople'

/*
 * The card of a person of another server: their e-mail, phone and the
 * visibility they chose live on the ToM of THEIR server, which knows their
 * address book. The own ToM knows nothing of them. The client registers at
 * that ToM with a Matrix OpenID token (Identity Service API v2,
 * /account/register), never with its access token.
 */
const BOB_ID = '@bob:twake.app'
const TOM = 'https://tom.twake.app'
const OPENID = {
  access_token: 'openid-of-alice',
  expires_in: 3600,
  matrix_server_name: 'linagora.com'
}
const BOB_INFO = {
  address: BOB_ID,
  uid: BOB_ID,
  display_name: 'Bob',
  emails: ['bob@twake.app'],
  mail: 'bob@twake.app',
  phones: ['+33612345678']
}

interface Handlers {
  wellKnown?: () => Response
  register?: () => Response
  userInfo?: (authorization: string | null) => Response
}

function routeFetch(handlers: Handlers): jest.Mock {
  return jest.fn((input: string | URL, init?: RequestInit) => {
    const url = input instanceof URL ? input.href : input
    const headers = new Headers(init?.headers)
    if (url === 'https://twake.app/.well-known/matrix/client') {
      return Promise.resolve(
        handlers.wellKnown?.() ?? answer(200, { 't.server': { base_url: TOM } })
      )
    }
    if (url === `${TOM}/_matrix/identity/v2/account/register`) {
      return Promise.resolve(
        handlers.register?.() ?? answer(200, { token: 'identity-token' })
      )
    }
    if (url === `${TOM}/_twake/v1/user_info/${encodeURIComponent(BOB_ID)}`) {
      return Promise.resolve(
        handlers.userInfo?.(headers.get('authorization')) ??
          answer(200, BOB_INFO)
      )
    }
    return Promise.reject(new TypeError(`unexpected ${url}`))
  })
}

function callsTo(fetchMock: jest.Mock, fragment: string): unknown[][] {
  return fetchMock.mock.calls.filter(([input]) =>
    String(input instanceof URL ? input.href : input).includes(fragment)
  ) as unknown[][]
}

describe('RemoteTomPeople, the card of a person of another server', () => {
  const realFetch = global.fetch
  let fetchMock: jest.Mock
  const getOpenIdToken = jest.fn<Promise<typeof OPENID>, []>()
  let people: RemoteTomPeople

  function useFetch(handlers: Handlers): void {
    fetchMock = routeFetch(handlers)
    global.fetch = fetchMock
  }

  beforeEach(() => {
    getOpenIdToken.mockResolvedValue(OPENID)
    people = new RemoteTomPeople(getOpenIdToken)
    useFetch({})
  })

  afterEach(() => {
    global.fetch = realFetch
  })

  it('reads their e-mail and phone from the ToM of their server', async () => {
    const contact = await people.fetchContact(BOB_ID)

    expect(contact).toEqual(
      expect.objectContaining({
        userId: BOB_ID,
        emails: ['bob@twake.app'],
        phones: ['+33612345678']
      })
    )
  })

  it('registers there with the OpenID token of the user as the body', async () => {
    await people.fetchContact(BOB_ID)

    const [[, init]] = callsTo(
      fetchMock,
      '/_matrix/identity/v2/account/register'
    ) as [[string, RequestInit]]
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual(OPENID)
  })

  it('asks for the person with the identity token it got, never with the OpenID or access token', async () => {
    const seen: (string | null)[] = []
    useFetch({
      userInfo: authorization => {
        seen.push(authorization)
        return answer(200, BOB_INFO)
      }
    })

    await people.fetchContact(BOB_ID)

    expect(seen).toEqual(['Bearer identity-token'])
  })

  it('sends the access token of the user to no other server', async () => {
    await people.fetchContact(BOB_ID)

    const sent = fetchMock.mock.calls.map(([, init]) =>
      JSON.stringify((init as RequestInit | undefined)?.headers ?? {})
    )
    expect(sent.join()).not.toMatch(/syt_|access-token-of-alice/)
  })

  it('registers once per server and reuses the identity token for later cards', async () => {
    await people.fetchContact(BOB_ID)
    await people.fetchContact(BOB_ID)

    expect(callsTo(fetchMock, '/account/register')).toHaveLength(1)
    expect(callsTo(fetchMock, '/_twake/v1/user_info/')).toHaveLength(2)
    expect(getOpenIdToken).toHaveBeenCalledTimes(1)
  })

  it('registers again, once, when the token is refused with a 401, and answers with the retry', async () => {
    let registrations = 0
    useFetch({
      register: () =>
        answer(200, { token: `identity-${String(++registrations)}` }),
      userInfo: authorization =>
        authorization === 'Bearer identity-2'
          ? answer(200, BOB_INFO)
          : answer(401, { errcode: 'M_UNKNOWN_TOKEN' })
    })

    const contact = await people.fetchContact(BOB_ID)

    expect(contact?.userId).toBe(BOB_ID)
    expect(registrations).toBe(2)
  })

  it('gives up with null when the retry is refused too, without looping', async () => {
    useFetch({ userInfo: () => answer(401) })

    expect(await people.fetchContact(BOB_ID)).toBeNull()
    expect(callsTo(fetchMock, '/account/register')).toHaveLength(2)
  })

  it('has no card fields, and asks no ToM, when their server runs none', async () => {
    useFetch({ wellKnown: () => answer(200, {}) })

    expect(await people.fetchContact(BOB_ID)).toBeNull()
    expect(callsTo(fetchMock, '/account/register')).toHaveLength(0)
    expect(callsTo(fetchMock, '/_twake/')).toHaveLength(0)
    expect(getOpenIdToken).not.toHaveBeenCalled()
  })

  it.each<[string, Handlers]>([
    ['their well-known cannot be read', { wellKnown: () => answer(500) }],
    ['their ToM refuses the registration', { register: () => answer(403) }],
    ['their ToM answers an error', { userInfo: () => answer(500) }],
    [
      'their ToM answers something that is not a person',
      { userInfo: () => answer(200, 'nope') }
    ]
  ])('answers null, never throws, when %s', async (_name, handlers) => {
    useFetch(handlers)

    expect(await people.fetchContact(BOB_ID)).toBeNull()
  })

  it('answers null when the network is down', async () => {
    global.fetch = jest.fn(() => Promise.reject(new TypeError('offline')))

    expect(await people.fetchContact(BOB_ID)).toBeNull()
  })

  it('answers null when the OpenID token cannot be had', async () => {
    const failing = new RemoteTomPeople(() => Promise.reject(new Error('no')))

    expect(await failing.fetchContact(BOB_ID)).toBeNull()
  })
})
