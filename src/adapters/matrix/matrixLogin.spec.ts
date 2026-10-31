import { createServer, type Server } from 'node:http'
import { type AddressInfo } from 'node:net'

import {
  buildSsoLoginUrl,
  claimLoginToken,
  deviceIdStorageKey,
  forgetDeviceId,
  loginWithPassword,
  loginWithToken,
  readDeviceId,
  readLoginToken,
  saveDeviceId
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

  it('ignores a trailing slash of the homeserver', () => {
    const url = buildSsoLoginUrl('https://matrix.twake.app/', 'https://c/cb')

    expect(new URL(url).pathname).toBe('/_matrix/client/v3/login/sso/redirect')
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

  it('exchanges the login token for a session', async () => {
    const credentials = await loginWithToken(homeserver.url, 'tok-1')

    expect(credentials).toEqual({
      homeserverUrl: homeserver.url,
      userId: '@alice:twake.app',
      deviceId: 'NEWDEVICE',
      accessToken: 'syt_token'
    })
    expect(homeserver.loginRequests).toEqual([
      { type: 'm.login.token', token: 'tok-1' }
    ])
  })

  it('asks for the device of the previous sign-in again', async () => {
    const credentials = await loginWithToken(homeserver.url, 'tok-2', {
      deviceId: 'MYDEVICE'
    })

    expect(homeserver.loginRequests).toEqual([
      { type: 'm.login.token', token: 'tok-2', device_id: 'MYDEVICE' }
    ])
    expect(credentials.deviceId).toBe('MYDEVICE')
  })

  it('names a new device, so that the list of devices does not show its id', async () => {
    await loginWithToken(homeserver.url, 'tok-4', {
      deviceName: 'Twake Chat (Firefox on Linux)'
    })

    expect(homeserver.loginRequests).toEqual([
      {
        type: 'm.login.token',
        token: 'tok-4',
        initial_device_display_name: 'Twake Chat (Firefox on Linux)'
      }
    ])
  })
})

describe('loginWithPassword', () => {
  it('signs in with a user and a password', async () => {
    const homeserver = await startFakeHomeserver()

    const credentials = await loginWithPassword(
      homeserver.url,
      'alice',
      'secret',
      { deviceName: 'Twake Chat (web)' }
    )
    await homeserver.close()

    expect(homeserver.loginRequests).toEqual([
      {
        type: 'm.login.password',
        identifier: { type: 'm.id.user', user: 'alice' },
        password: 'secret',
        initial_device_display_name: 'Twake Chat (web)'
      }
    ])
    expect(credentials.userId).toBe('@alice:twake.app')
  })
})

describe('the device id of an account', () => {
  const ALICE = {
    homeserverUrl: 'https://matrix.twake.app',
    userId: '@alice:twake.app',
    deviceId: 'ALICEDEV',
    accessToken: 'syt'
  }

  it('is kept per account, so that two accounts of one homeserver keep theirs', () => {
    const storage = memoryStorage()
    saveDeviceId(storage, ALICE)
    saveDeviceId(storage, {
      ...ALICE,
      userId: '@bob:twake.app',
      deviceId: 'BOBDEV'
    })

    expect(readDeviceId(storage, ALICE)).toBe('ALICEDEV')
    expect(readDeviceId(storage, { ...ALICE, userId: '@bob:twake.app' })).toBe(
      'BOBDEV'
    )
  })

  it('reads the one kept per homeserver before multi-account, then moves it', () => {
    const storage = memoryStorage()
    storage.setItem(deviceIdStorageKey(ALICE.homeserverUrl), 'OLDDEV')

    expect(readDeviceId(storage, { homeserverUrl: ALICE.homeserverUrl })).toBe(
      'OLDDEV'
    )
    saveDeviceId(storage, { ...ALICE, deviceId: 'OLDDEV' })

    expect(storage.getItem(deviceIdStorageKey(ALICE.homeserverUrl))).toBe(null)
    expect(readDeviceId(storage, ALICE)).toBe('OLDDEV')
  })

  it('asks the device of the account signed in last when the sessions are gone', () => {
    const storage = memoryStorage()
    saveDeviceId(storage, ALICE)

    expect(readDeviceId(storage, { homeserverUrl: ALICE.homeserverUrl })).toBe(
      'ALICEDEV'
    )
    forgetDeviceId(storage, ALICE)
    expect(readDeviceId(storage, { homeserverUrl: ALICE.homeserverUrl })).toBe(
      null
    )
  })

  it('never takes the device of another homeserver', () => {
    const storage = memoryStorage()
    storage.setItem(deviceIdStorageKey('https://other.example.com'), 'FOREIGN')

    expect(readDeviceId(storage, { homeserverUrl: ALICE.homeserverUrl })).toBe(
      null
    )
  })

  it('is forgotten with the old key when it held this device', () => {
    const storage = memoryStorage()
    saveDeviceId(storage, ALICE)
    // As an older build wrote it again meanwhile
    storage.setItem(deviceIdStorageKey(ALICE.homeserverUrl), 'ALICEDEV')
    forgetDeviceId(storage, ALICE)

    expect(readDeviceId(storage, ALICE)).toBe(null)
  })

  it('keeps the old key of another account of the homeserver', () => {
    const storage = memoryStorage()
    // Alice's device, kept before multi-account
    storage.setItem(deviceIdStorageKey(ALICE.homeserverUrl), 'ALICEDEV')
    const bob = { ...ALICE, userId: '@bob:twake.app', deviceId: 'BOBDEV' }
    saveDeviceId(storage, bob)
    forgetDeviceId(storage, bob)

    expect(storage.getItem(deviceIdStorageKey(ALICE.homeserverUrl))).toBe(
      'ALICEDEV'
    )
  })
})

describe('claimLoginToken', () => {
  let server: Server
  let url: string

  beforeEach(async () => {
    // Synapse: 403 for a token it did not issue
    server = createServer((request, response) => {
      let body = ''
      request.on('data', (chunk: Buffer) => {
        body += chunk.toString()
      })
      request.on('end', () => {
        const { token } = JSON.parse(body) as { token: string }
        response.setHeader('Content-Type', 'application/json')
        response.statusCode =
          token === 'ours' ? 200 : token === 'foreign' ? 403 : 500
        response.end(
          JSON.stringify(
            token === 'ours'
              ? {
                  user_id: '@alice:twake.app',
                  device_id: 'PROBE',
                  access_token: 'syt_probe'
                }
              : { errcode: 'M_FORBIDDEN', error: 'Invalid login token' }
          )
        )
      })
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`
  })

  afterEach(async () => {
    await new Promise(resolve => server.close(resolve))
  })

  it('gives the session when the server issued the token', async () => {
    await expect(claimLoginToken(url, 'ours')).resolves.toMatchObject({
      userId: '@alice:twake.app'
    })
  })

  it('says null when the server did not issue it', async () => {
    await expect(claimLoginToken(url, 'foreign')).resolves.toBeNull()
  })

  it('throws on any other answer, so that the token is not handed on', async () => {
    await expect(claimLoginToken(url, 'broken')).rejects.toThrow()
  })
})
