import { isEmbedded, relayEmbedCallback, signInWithPopup } from './embedSignIn'

const ORIGIN = 'https://chat.twake.test'

describe('the sign-in of Chat inside Twake Space', () => {
  let popup: { location: { href: string }; close: jest.Mock }
  let open: jest.Mock<object | null, [string]>
  beforeEach(() => {
    popup = { location: { href: '' }, close: jest.fn() }
    open = jest.fn<object | null, [string]>(() => popup)
    Object.assign(globalThis, {
      window: { location: { origin: ORIGIN }, open, close: jest.fn() }
    })
  })

  it('is the mode of the embed routes only', () => {
    expect(isEmbedded('/embed/rooms/!a:t')).toBe(true)
    expect(isEmbedded('/rooms/!a:t')).toBe(false)
  })

  it('takes the callback of its own sign-in, not of another frame', async () => {
    const answer = signInWithPopup(redirect => `https://sso/?to=${redirect}`)
    // The popup opens at once (the click allows it), then goes to the SSO
    expect(open).toHaveBeenCalledTimes(1)
    await Promise.resolve()
    const redirect = new URL(
      new URL(popup.location.href).searchParams.get('to') ?? ''
    )
    expect(redirect.pathname).toBe('/embed/callback')

    const other = new URL(redirect)
    other.searchParams.set('state', 'another')
    other.searchParams.set('loginToken', 'not-mine')
    expect(
      relayEmbedCallback({ pathname: other.pathname, href: other.href })
    ).toBe(true)
    redirect.searchParams.set('loginToken', 'mine')
    relayEmbedCallback({ pathname: redirect.pathname, href: redirect.href })

    expect((await answer).searchParams.get('loginToken')).toBe('mine')
  })

  it('hands over the callback of the Twake SSO, by its state only', () => {
    expect(
      relayEmbedCallback({
        pathname: '/oidc/callback',
        href: `${ORIGIN}/oidc/callback?code=c&state=embed-1`
      })
    ).toBe(true)
    expect(
      relayEmbedCallback({
        pathname: '/oidc/callback',
        href: `${ORIGIN}/oidc/callback?code=c&state=1`
      })
    ).toBe(false)
  })

  it('lets the app start on any other page', () => {
    expect(
      relayEmbedCallback({ pathname: '/callback', href: `${ORIGIN}/callback` })
    ).toBe(false)
  })

  it('says when the browser blocked the popup', async () => {
    open.mockReturnValue(null)
    await expect(signInWithPopup(redirect => redirect)).rejects.toThrow(
      'popup_blocked'
    )
  })
})
