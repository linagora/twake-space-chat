import { MatrixError } from 'matrix-js-sdk'

import { makeSsoReauthenticate, readSsoSession } from './ssoReauthenticate'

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

  it('gives up when the user closes the page, and on a server without SSO', async () => {
    const reauthenticate = makeSsoReauthenticate(HOMESERVER, () =>
      Promise.reject(new Error('closed'))
    )

    await expect(
      reauthenticate(() => Promise.reject(uiaError(['m.login.sso'])))
    ).rejects.toThrow('closed')
    expect(readSsoSession(uiaError(['m.login.password']))).toBe(null)
  })
})
