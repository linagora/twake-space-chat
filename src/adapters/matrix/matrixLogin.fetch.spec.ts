import {
  claimLoginToken,
  loginWithPassword,
  loginWithToken
} from './matrixLogin'
import { readRetryAfterSeconds } from './sessionStore'

jest.mock('matrix-js-sdk', () => {
  throw new Error('matrix-js-sdk loaded on the page')
})

describe('the sign-in of the page (#1802)', () => {
  const realFetch = globalThis.fetch
  let answer: { status: number; body: unknown }
  const requests: { url: string; body: unknown }[] = []

  beforeEach(() => {
    requests.length = 0
    globalThis.fetch = jest.fn(
      (input: RequestInfo | URL, init?: RequestInit) => {
        requests.push({
          url: input as string,
          body: JSON.parse(init?.body as string) as unknown
        })
        return Promise.resolve(
          new Response(JSON.stringify(answer.body), { status: answer.status })
        )
      }
    ) as typeof fetch
  })
  afterEach(() => {
    globalThis.fetch = realFetch
  })

  it('signs in without loading matrix-js-sdk', async () => {
    answer = {
      status: 200,
      body: { user_id: '@a:hs', device_id: 'DEV', access_token: 'syt' }
    }

    await expect(loginWithToken('https://hs.test/', 'tok')).resolves.toEqual({
      homeserverUrl: 'https://hs.test/',
      userId: '@a:hs',
      deviceId: 'DEV',
      accessToken: 'syt'
    })
    expect(requests).toEqual([
      {
        url: 'https://hs.test/_matrix/client/v3/login',
        body: { type: 'm.login.token', token: 'tok' }
      }
    ])
  })

  it('keeps the wait the homeserver asks for, so that the rate limit is shown', async () => {
    answer = {
      status: 429,
      body: { errcode: 'M_LIMIT_EXCEEDED', retry_after_ms: 2500 }
    }

    const error: unknown = await loginWithToken('https://hs.test', 'tok').catch(
      (caught: unknown) => caught
    )

    expect(readRetryAfterSeconds(error)).toBe(3)
  })

  it('names the refusal of a password, so that the account screen explains it', async () => {
    answer = { status: 403, body: { errcode: 'M_FORBIDDEN', error: 'Nope' } }

    const error: unknown = await loginWithPassword(
      'https://hs.test',
      'alice',
      'wrong'
    ).catch((caught: unknown) => caught)

    expect(error).toMatchObject({ httpStatus: 403, errcode: 'M_FORBIDDEN' })
  })

  it('throws on a 403 that is no Matrix answer, so that a proxy never vouches for a token', async () => {
    globalThis.fetch = jest.fn(() =>
      Promise.resolve(new Response('Forbidden', { status: 403 }))
    ) as typeof fetch

    await expect(claimLoginToken('https://hs.test', 'tok')).rejects.toThrow()
  })

  it('says null for a token the homeserver refuses with a Matrix error', async () => {
    answer = { status: 403, body: { errcode: 'M_FORBIDDEN' } }

    await expect(claimLoginToken('https://hs.test', 'tok')).resolves.toBeNull()
  })

  it('sends no cookie and no referrer, as the SDK did', async () => {
    answer = {
      status: 200,
      body: { user_id: '@a:hs', device_id: 'D', access_token: 't' }
    }

    await loginWithToken('https://hs.test', 'tok')

    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        credentials: 'omit',
        referrerPolicy: 'no-referrer'
      })
    )
  })

  it.each([
    ['an HTML page', new Response('<html>', { status: 200 })],
    ['a body cut short', new Response('{"user_id":', { status: 200 })],
    [
      'a body with an empty access token',
      new Response(
        JSON.stringify({ user_id: '@a:hs', device_id: 'D', access_token: '' }),
        { status: 200 }
      )
    ],
    [
      'a body with no access token',
      new Response(JSON.stringify({ user_id: '@a:hs', device_id: 'D' }), {
        status: 200
      })
    ]
  ])(
    'refuses a success that is %s, so that nothing is stored',
    async (_, reply) => {
      globalThis.fetch = jest.fn(() => Promise.resolve(reply)) as typeof fetch

      await expect(loginWithToken('https://hs.test', 'tok')).rejects.toThrow()
    }
  )
})
