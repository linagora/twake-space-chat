import { WorkplaceStack, driveUrlOf } from './WorkplaceStack'
import { sso } from './testing'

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
          startLoginInPopup: () => Promise.resolve(),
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
        startLoginInPopup: () => Promise.resolve(),
        startLoginSilently: () => Promise.resolve()
      },
      'alice'
    )
    await expect(stack.sdk()).rejects.toThrow('no_workplace')
  })

  it('signs in without opening a popup while the SSO session is alive', async () => {
    const popup = jest.fn(() => Promise.resolve())
    const silently = jest.fn(() => Promise.resolve())
    const live = {
      ...sso,
      startLoginInPopup: popup,
      startLoginSilently: silently
    }
    await new WorkplaceStack('https://{workplaceFqdn}', live, 'alice').signIn()
    expect(popup).not.toHaveBeenCalled()
    expect(silently).toHaveBeenCalledTimes(1)
  })

  it('opens the popup once when the silent sign-in is refused', async () => {
    const popup = jest.fn(() => Promise.resolve())
    const silently = jest.fn(() => Promise.reject(new Error('login_required')))
    const refused = {
      ...sso,
      startLoginInPopup: popup,
      startLoginSilently: silently
    }
    await new WorkplaceStack(
      'https://{workplaceFqdn}',
      refused,
      'alice'
    ).signIn()
    expect(silently).toHaveBeenCalledTimes(1)
    expect(popup).toHaveBeenCalledTimes(1)
  })

  it('opens the popup at once on the next click once the silent sign-in was refused', async () => {
    const popup = jest
      .fn<Promise<void>, []>()
      .mockRejectedValueOnce(new Error('popup_blocked'))
      .mockResolvedValueOnce(undefined)
    const silently = jest.fn(() => Promise.reject(new Error('login_required')))
    const stack = new WorkplaceStack(
      'https://{workplaceFqdn}',
      { ...sso, startLoginInPopup: popup, startLoginSilently: silently },
      'alice'
    )
    await expect(stack.signIn()).rejects.toThrow('popup_blocked')
    await stack.signIn()
    expect(silently).toHaveBeenCalledTimes(1)
    expect(popup).toHaveBeenCalledTimes(2)
  })
})
