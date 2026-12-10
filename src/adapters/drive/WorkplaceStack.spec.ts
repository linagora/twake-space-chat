import { WorkplaceStack, driveUrlOf } from './WorkplaceStack'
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
      // The ID token expired: the stack's own token still serves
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
})
