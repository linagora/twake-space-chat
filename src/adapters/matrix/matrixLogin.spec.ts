import { createServer, type Server } from 'node:http'
import { type AddressInfo } from 'node:net'

import {
  buildSsoLoginUrl,
  deviceIdStorageKey,
  loginWithToken,
  readLoginToken
} from './matrixLogin'
import { memoryStorage } from './testing'

interface FakeHomeserver {
  url: string
  loginRequests: Record<string, unknown>[]
  close: () => Promise<void>
}

/** A homeserver that answers `POST /login` the way Synapse does. */
const startFakeHomeserver = async (): Promise<FakeHomeserver> => {
  const loginRequests: Record<string, unknown>[] = []
  const server: Server = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk: Buffer) => {
      body += chunk.toString()
    })
    request.on('end', () => {
      response.setHeader('Content-Type', 'application/json')
      if (request.method === 'POST' && request.url?.endsWith('/login')) {
        const payload = JSON.parse(body) as Record<string, unknown>
        loginRequests.push(payload)
        const deviceId =
          typeof payload.device_id === 'string'
            ? payload.device_id
            : 'NEWDEVICE'
        response.end(
          JSON.stringify({
            user_id: '@alice:twake.app',
            access_token: 'syt_token',
            device_id: deviceId
          })
        )
      } else {
        response.statusCode = 404
        response.end('{}')
      }
    })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${String(port)}`,
    loginRequests,
    close: () =>
      new Promise<void>(resolve => {
        server.close(() => {
          resolve()
        })
      })
  }
}

describe('buildSsoLoginUrl', () => {
  it('points at the SSO redirect of the homeserver, with the way back', () => {
    const url = new URL(
      buildSsoLoginUrl(
        'https://matrix.twake.app',
        'https://chat.twake.app/callback'
      )
    )

    expect(url.origin + url.pathname).toBe(
      'https://matrix.twake.app/_matrix/client/v3/login/sso/redirect'
    )
    expect(url.searchParams.get('redirectUrl')).toBe(
      'https://chat.twake.app/callback'
    )
  })

  it('picks the identity provider when one is given', () => {
    const url = buildSsoLoginUrl(
      'https://matrix.twake.app',
      'https://chat.twake.app/callback',
      'twake'
    )

    expect(new URL(url).pathname).toBe(
      '/_matrix/client/v3/login/sso/redirect/twake'
    )
  })
})

describe('readLoginToken', () => {
  it('reads the token the homeserver put in the callback URL', () => {
    expect(
      readLoginToken(new URL('https://chat.twake.app/callback?loginToken=abc'))
    ).toBe('abc')
    expect(readLoginToken(new URL('https://chat.twake.app/callback'))).toBe(
      null
    )
  })
})

describe('loginWithToken', () => {
  let homeserver: FakeHomeserver

  beforeEach(async () => {
    homeserver = await startFakeHomeserver()
  })

  afterEach(async () => {
    await homeserver.close()
  })

  it('exchanges the login token for a session and remembers the device', async () => {
    const storage = memoryStorage()

    const credentials = await loginWithToken(homeserver.url, 'tok-1', storage)

    expect(credentials).toEqual({
      homeserverUrl: homeserver.url,
      userId: '@alice:twake.app',
      deviceId: 'NEWDEVICE',
      accessToken: 'syt_token'
    })
    expect(homeserver.loginRequests).toEqual([
      { type: 'm.login.token', token: 'tok-1' }
    ])
    expect(storage.getItem(deviceIdStorageKey(homeserver.url))).toBe(
      'NEWDEVICE'
    )
  })

  it('asks for the same device again after a reload', async () => {
    const storage = memoryStorage()
    storage.setItem(deviceIdStorageKey(homeserver.url), 'MYDEVICE')

    const credentials = await loginWithToken(homeserver.url, 'tok-2', storage)

    expect(homeserver.loginRequests).toEqual([
      { type: 'm.login.token', token: 'tok-2', device_id: 'MYDEVICE' }
    ])
    expect(credentials.deviceId).toBe('MYDEVICE')
  })

  it('names a new device, so that the list of devices does not show its id', async () => {
    const credentials = await loginWithToken(
      homeserver.url,
      'tok-4',
      memoryStorage(),
      'Twake Chat (Firefox on Linux)'
    )

    expect(homeserver.loginRequests).toEqual([
      {
        type: 'm.login.token',
        token: 'tok-4',
        initial_device_display_name: 'Twake Chat (Firefox on Linux)'
      }
    ])
    expect(credentials.deviceId).toBe('NEWDEVICE')
  })

  it('does not reuse the device of another homeserver', async () => {
    const storage = memoryStorage()
    storage.setItem(deviceIdStorageKey('https://other.example.com'), 'FOREIGN')

    const credentials = await loginWithToken(homeserver.url, 'tok-3', storage)

    expect(homeserver.loginRequests).toEqual([
      { type: 'm.login.token', token: 'tok-3' }
    ])
    expect(credentials.deviceId).toBe('NEWDEVICE')
  })
})
