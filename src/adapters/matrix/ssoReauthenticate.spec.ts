import { MatrixError } from 'matrix-js-sdk'

import { makeSsoReauthenticate, readFallbackAuth } from './ssoReauthenticate'

const HOMESERVER = 'https://matrix.twake.app'

const uiaError = (stages: string[]): MatrixError =>
  new MatrixError({ session: 'abc', flows: [{ stages }] }, 401)

describe('makeSsoReauthenticate', () => {
  it('sends the request once when the server asks for nothing', async () => {
    const opened: string[] = []
    const calls: unknown[] = []
    const reauthenticate = makeSsoReauthenticate(HOMESERVER, url => {
      opened.push(url)
      return Promise.resolve()
    })

    await reauthenticate(auth => {
      calls.push(auth)
      return Promise.resolve()
    })

    expect(calls).toEqual([null])
    expect(opened).toEqual([])
  })

  it('opens the SSO fallback page, then replays the request with the session', async () => {
    const opened: string[] = []
    const calls: unknown[] = []
    const reauthenticate = makeSsoReauthenticate(HOMESERVER, url => {
      opened.push(url)
      return Promise.resolve()
    })

    await reauthenticate(auth => {
      calls.push(auth)
      return auth === null
        ? Promise.reject(uiaError(['m.login.sso']))
        : Promise.resolve()
    })

    expect(opened).toEqual([
      `${HOMESERVER}/_matrix/client/v3/auth/m.login.sso/fallback/web?session=abc`
    ])
    expect(calls).toEqual([null, { session: 'abc' }])
  })

  it('opens the fallback page of the first stage when there is no SSO', async () => {
    const opened: string[] = []
    const reauthenticate = makeSsoReauthenticate(HOMESERVER, url => {
      opened.push(url)
      return Promise.resolve()
    })

    await reauthenticate(auth =>
      auth === null
        ? Promise.reject(uiaError(['m.login.terms']))
        : Promise.resolve()
    )

    expect(opened).toEqual([
      `${HOMESERVER}/_matrix/client/v3/auth/m.login.terms/fallback/web?session=abc`
    ])
  })

  it('opens no page for the password, which has none on Synapse', () => {
    expect(readFallbackAuth(uiaError(['m.login.password']))).toBe(null)
  })

  it('gives up when the user closes the page, and on an error that is no UIA', async () => {
    const reauthenticate = makeSsoReauthenticate(HOMESERVER, () =>
      Promise.reject(new Error('closed'))
    )

    await expect(
      reauthenticate(() => Promise.reject(uiaError(['m.login.sso'])))
    ).rejects.toThrow('closed')
    expect(readFallbackAuth(new MatrixError({}, 500))).toBe(null)
    expect(readFallbackAuth(uiaError([]))).toBe(null)
  })
})
