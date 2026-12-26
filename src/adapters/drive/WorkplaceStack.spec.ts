import { type Sdk } from '@linagora/twake-sdk'

import { WorkplaceStack, driveUrlOf, intentsOf } from './WorkplaceStack'
import { sso, stackAnswer, TOKEN_EXCHANGE } from './testing'

describe('driveUrlOf', () => {
  it('finds the workplace of the user, whose stack serves Drive, B2C and B2B', () => {
    const template = 'https://{workplaceFqdn.localpart}.dev.twake.lin-saas.com'
    expect(
      driveUrlOf(template, {
        email: 'khaled@twake.app',
        workplaceFqdn: 'khaled.dev.twake.lin-saas.com'
      })
    ).toBe('https://khaled.dev.twake.lin-saas.com')
    expect(
      driveUrlOf(template, {
        email: 'khaled@linagora.com',
        workplaceFqdn: 'khaledtwakespaceibbc4a.dev.twake.lin-saas.com'
      })
    ).toBe('https://khaledtwakespaceibbc4a.dev.twake.lin-saas.com')
    expect(
      driveUrlOf(
        'https://{workplaceFqdn.localpart}-drive.{workplaceFqdn.domain}',
        {
          email: 'a@b',
          workplaceFqdn: 'alice.twake.app'
        }
      )
    ).toBe('https://alice-drive.twake.app')
  })

  it('takes the part of the e-mail before « @ » for {localpart}', () => {
    expect(
      driveUrlOf('https://{localpart}-drive.twake.app', {
        email: 'alice@twake.app',
        workplaceFqdn: null
      })
    ).toBe('https://alice-drive.twake.app')
  })
})

describe('WorkplaceStack', () => {
  it('exchanges the ID token once for the adapters that share it', async () => {
    const realFetch = global.fetch
    const exchange = jest.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            access_token: 'stack',
            refresh_token: 'r',
            client_id: 'c',
            client_secret: 's'
          })
      })
    )
    global.fetch = exchange as never
    let idToken: string | null = 'id'
    try {
      const stack = new WorkplaceStack(
        'https://{workplaceFqdn}',
        {
          getIdToken: () => idToken,
          getEmail: () => 'alice@twake.app',
          getWorkplaceFqdn: () => 'alice.twake.app',
          startLoginSilently: () => Promise.resolve()
        },
        'alice'
      )
      const [first, second] = await Promise.all([stack.sdk(), stack.sdk()])
      expect(await stack.sdk()).toBe(first)
      expect(second).toBe(first)
      expect(exchange).toHaveBeenCalledTimes(1)
      idToken = null
      expect(stack.isSignedIn()).toBe(true)
      expect(await stack.sdk()).toBe(first)
    } finally {
      global.fetch = realFetch
    }
  })

  it('needs the workplace the template names', async () => {
    const stack = new WorkplaceStack(
      'https://{workplaceFqdn}',
      {
        getIdToken: () => 'id',
        getEmail: () => null,
        getWorkplaceFqdn: () => null,
        startLoginSilently: () => Promise.resolve()
      },
      'alice'
    )
    await expect(stack.sdk()).rejects.toThrow('no_workplace')
  })

  it('signs in by the hidden frame, then exchanges the ID token once, never a popup', async () => {
    const realFetch = global.fetch
    const exchange = jest.fn((_url: string) => stackAnswer(TOKEN_EXCHANGE))
    global.fetch = exchange as never
    let idToken: string | null = null
    const silently = jest.fn(() => {
      idToken = 'id'
      return Promise.resolve()
    })
    try {
      const stack = new WorkplaceStack(
        'https://{workplaceFqdn}',
        { ...sso, getIdToken: () => idToken, startLoginSilently: silently },
        'alice'
      )
      expect(stack.isSignedIn()).toBe(false)

      await stack.signIn()

      expect(silently).toHaveBeenCalledTimes(1)
      expect(exchange).toHaveBeenCalledTimes(1)
      expect(String(exchange.mock.calls[0]?.[0])).toContain('token_exchange')
      expect(stack.isSignedIn()).toBe(true)
    } finally {
      global.fetch = realFetch
    }
  })

  it('signs in by the window the page gives instead of the hidden frame', async () => {
    const realFetch = global.fetch
    global.fetch = jest.fn(() => stackAnswer(TOKEN_EXCHANGE)) as never
    let idToken: string | null = null
    const silently = jest.fn()
    const inWindow = jest.fn(() => {
      idToken = 'id'
      return Promise.resolve()
    })
    try {
      const stack = new WorkplaceStack(
        'https://{workplaceFqdn}',
        { ...sso, getIdToken: () => idToken, startLoginSilently: silently },
        'alice',
        inWindow
      )

      await stack.signIn()

      expect(inWindow).toHaveBeenCalledTimes(1)
      expect(silently).not.toHaveBeenCalled()
      expect(stack.isSignedIn()).toBe(true)
    } finally {
      global.fetch = realFetch
    }
  })

  it('rejects the sign-in when the silent sign-in fails, and exchanges nothing', async () => {
    const realFetch = global.fetch
    const exchange = jest.fn(() => stackAnswer(TOKEN_EXCHANGE))
    global.fetch = exchange as never
    try {
      const stack = new WorkplaceStack(
        'https://{workplaceFqdn}',
        {
          ...sso,
          getIdToken: () => null,
          startLoginSilently: () => Promise.reject(new Error('login_required'))
        },
        'alice'
      )

      await expect(stack.signIn()).rejects.toThrow('login_required')

      expect(exchange).not.toHaveBeenCalled()
      expect(stack.isSignedIn()).toBe(false)
    } finally {
      global.fetch = realFetch
    }
  })

  describe('a token exchange the stack refuses 400 (#1466, #1257, #1073)', () => {
    const invalid = (): Promise<Partial<Response>> =>
      Promise.resolve({
        ok: false,
        status: 400,
        headers: new Headers({ 'Content-Type': 'application/json' }),
        json: () => Promise.resolve({})
      })

    function aRefusingStack(refusals: number): {
      stack: WorkplaceStack
      exchange: jest.Mock
      renew: jest.Mock
      sent: string[]
    } {
      const sent: string[] = []
      let answered = 0
      const exchange = jest.fn((_url: string, init?: RequestInit) => {
        sent.push(JSON.stringify([init?.body, init?.headers]))
        answered += 1
        return answered <= refusals ? invalid() : stackAnswer(TOKEN_EXCHANGE)
      })
      global.fetch = exchange as never
      let n = 1
      const renew = jest.fn(() => {
        n += 1
        return Promise.resolve()
      })
      const stack = new WorkplaceStack(
        'https://{workplaceFqdn}',
        {
          ...sso,
          getIdToken: () => `id${String(n)}`,
          startLoginSilently: renew
        },
        'alice'
      )
      return { stack, exchange, renew, sent }
    }

    const realFetch = global.fetch
    afterEach(() => {
      global.fetch = realFetch
    })

    it('renews the ID token silently and exchanges again once with the new one', async () => {
      const { stack, exchange, renew, sent } = aRefusingStack(1)

      const sdk = await stack.sdk()

      expect(sdk.status).toBe('ready')
      expect(renew).toHaveBeenCalledTimes(1)
      expect(exchange).toHaveBeenCalledTimes(2)
      expect(sent[0]).toContain('id1')
      expect(sent[1]).toContain('id2')
    })

    it('renews once only when the new token is refused too, then throws', async () => {
      const { stack, exchange, renew } = aRefusingStack(2)

      await expect(stack.sdk()).rejects.toThrow('token_exchange 400')

      expect(renew).toHaveBeenCalledTimes(1)
      expect(exchange).toHaveBeenCalledTimes(2)
    })

    it('lets an error that is no refusal of the stack through, without renewing', async () => {
      const { stack, renew } = aRefusingStack(0)
      const down = new TypeError('network down')
      global.fetch = jest.fn(() => Promise.reject(down)) as never

      const error: unknown = await stack
        .sdk()
        .catch((caught: unknown) => caught)

      expect(error).toBe(down)
      expect(renew).not.toHaveBeenCalled()
    })

    it('never sends a refused ID token again: the next call renews before it exchanges', async () => {
      const { stack, sent } = aRefusingStack(2)
      await expect(stack.sdk()).rejects.toThrow()

      const sdk = await stack.sdk()

      expect(sdk.status).toBe('ready')
      expect(sent).toHaveLength(3)
      expect(sent[2]).not.toContain('id1')
      expect(sent[2]).not.toContain('id2')
    })
  })
})

const HREF = 'https://alice-assistant.twake.app/?intent=i1'

const intentAnswer = (): unknown => ({
  data: {
    id: 'i1',
    type: 'io.cozy.intents',
    attributes: { services: [{ slug: 'assistant', href: HREF }] }
  }
})

const sdkOf = (fetchJSON: (path: string) => Promise<unknown>): Sdk => {
  const partial: Partial<Sdk> = { fetchJSON: fetchJSON as Sdk['fetchJSON'] }
  return partial as Sdk
}

function fakeSdk(mint: () => Promise<unknown>): {
  sdk: Sdk
  fetchJSON: jest.Mock<Promise<unknown>, [string]>
} {
  const fetchJSON = jest.fn((path: string) =>
    path === '/auth/session_code' ? mint() : Promise.resolve(intentAnswer())
  )
  return { sdk: sdkOf(fetchJSON), fetchJSON }
}

const hrefOf = async (sdk: Sdk): Promise<URL> => {
  const intent = (await intentsOf(sdk).create(
    'OPEN',
    'io.cozy.ai.chat.conversations',
    {}
  )) as { attributes: { services: { href: string }[] } }
  return new URL(intent.attributes.services[0]?.href ?? '')
}

describe('intents of the stack', () => {
  it('carries a session code on the service, so the frame opens signed in', async () => {
    const { sdk, fetchJSON } = fakeSdk(() =>
      Promise.resolve({ session_code: 'abc' })
    )
    const href = await hrefOf(sdk)
    expect(href.searchParams.get('session_code')).toBe('abc')
    expect(href.searchParams.get('intent')).toBe('i1')
    expect(href.origin).toBe('https://alice-assistant.twake.app')
    expect(fetchJSON).toHaveBeenCalledWith(
      '/auth/session_code',
      expect.objectContaining({ method: 'POST' })
    )
  })

  it('mints one code for each intent created', async () => {
    let n = 0
    const { sdk, fetchJSON } = fakeSdk(() =>
      Promise.resolve({ session_code: `code${String((n += 1))}` })
    )
    const first = await hrefOf(sdk)
    const second = await hrefOf(sdk)
    expect(first.searchParams.get('session_code')).toBe('code1')
    expect(second.searchParams.get('session_code')).toBe('code2')
    expect(
      fetchJSON.mock.calls.filter(c => c[0] === '/auth/session_code')
    ).toHaveLength(2)
  })

  it.each([
    ['refused (401)', () => Promise.reject(new Error('401'))],
    ['unreachable', () => Promise.reject(new TypeError('Failed to fetch'))]
  ])('still opens, unchanged, when the code is %s', async (_name, mint) => {
    const { sdk } = fakeSdk(mint)
    expect((await hrefOf(sdk)).href).toBe(HREF)
  })

  it('mints nothing when an existing intent is fetched', async () => {
    const { sdk, fetchJSON } = fakeSdk(() =>
      Promise.resolve({ session_code: 'abc' })
    )
    const request = Reflect.get(intentsOf(sdk), 'request') as {
      get: (id: string) => Promise<unknown>
    }
    const intent = await request.get('i1')
    expect(JSON.stringify(intent)).not.toContain('session_code')
    expect(fetchJSON).toHaveBeenCalledTimes(1)
    expect(fetchJSON).not.toHaveBeenCalledWith(
      '/auth/session_code',
      expect.anything()
    )
  })

  it.each([
    ['GET', '/intents'],
    ['POST', '/intents/i1'],
    ['POST', '/files']
  ])('mints nothing for %s %s', async (method, path) => {
    const { sdk, fetchJSON } = fakeSdk(() =>
      Promise.resolve({ session_code: 'abc' })
    )
    const request = Reflect.get(intentsOf(sdk), 'request') as {
      fetchJSON: (m: string, p: string) => Promise<unknown>
    }
    const answer = await request.fetchJSON(method, path)
    expect(JSON.stringify(answer)).not.toContain('session_code')
    expect(fetchJSON).not.toHaveBeenCalledWith(
      '/auth/session_code',
      expect.anything()
    )
  })

  it('still resolves when the intent answers with no service', async () => {
    const fetchJSON = jest.fn((path: string) =>
      Promise.resolve(
        path === '/auth/session_code'
          ? { session_code: 'abc' }
          : { data: { id: 'i1', attributes: {} } }
      )
    )
    const sdk = sdkOf(fetchJSON)
    await expect(
      intentsOf(sdk).create('OPEN', 'io.cozy.ai.chat.conversations', {})
    ).resolves.toMatchObject({ id: 'i1' })
  })
})
