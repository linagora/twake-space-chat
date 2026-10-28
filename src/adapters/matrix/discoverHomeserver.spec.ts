import { createServer, type Server } from 'node:http'
import { type AddressInfo } from 'node:net'

import { discoverLogin, sameHomeserver, servesUser } from './discoverHomeserver'

interface FakeServer {
  url: string
  close: () => Promise<void>
}

/** A server that answers what discovery reads, by path; 404 for the rest. */
async function startServer(
  answers: (url: string) => Record<string, unknown> | null
): Promise<FakeServer> {
  const server: Server = createServer((request, response) => {
    const answer = answers(`http://${String(request.headers.host)}`)
    const body = answer?.[request.url ?? ''] ?? null
    response.setHeader('Content-Type', 'application/json')
    response.statusCode = body === null ? 404 : 200
    response.end(JSON.stringify(body ?? {}))
  })
  await new Promise<void>(resolve => server.listen(0, '0.0.0.0', resolve))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${String(port)}`,
    close: () =>
      new Promise<void>(resolve => {
        server.close(() => {
          resolve()
        })
      })
  }
}

const VERSIONS = {
  versions: ['v1.11', 'v1.12'],
  unstable_features: { 'org.matrix.simplified_msc3575': true }
}
const SSO_AND_PASSWORD = {
  flows: [
    {
      type: 'm.login.sso',
      identity_providers: [
        { id: 'oidc-twake', name: 'Twake' },
        { id: 'github', name: 'GitHub' }
      ]
    },
    { type: 'm.login.token' },
    { type: 'm.login.password' }
  ]
}

describe('discoverLogin', () => {
  it('follows the well-known of the server to its homeserver and lists the ways to sign in', async () => {
    const homeserver = await startServer(() => ({
      '/_matrix/client/versions': VERSIONS,
      '/_matrix/client/v3/login': SSO_AND_PASSWORD
    }))
    const server = await startServer(() => ({
      '/.well-known/matrix/client': {
        'm.homeserver': { base_url: homeserver.url }
      }
    }))

    const choices = await discoverLogin(`@alice:${server.url}`)
    await Promise.all([server.close(), homeserver.close()])

    expect(choices).toEqual({
      homeserverUrl: homeserver.url,
      serverName: server.url.replace('http://', ''),
      user: `@alice:${server.url}`,
      sso: {
        identityProviders: [
          { id: 'oidc-twake', name: 'Twake' },
          { id: 'github', name: 'GitHub' }
        ]
      },
      hasPassword: true,
      warnings: []
    })
  })

  it('warns, without blocking, when the server lacks authenticated media or sliding sync', async () => {
    const homeserver = await startServer(() => ({
      '/_matrix/client/versions': { versions: ['v1.10'] },
      '/_matrix/client/v3/login': SSO_AND_PASSWORD
    }))

    const choices = await discoverLogin(homeserver.url)
    await homeserver.close()

    expect(choices.warnings).toEqual([
      'no_authenticated_media',
      'no_sliding_sync'
    ])
  })

  it('tries the server itself when it has no well-known', async () => {
    const homeserver = await startServer(() => ({
      '/_matrix/client/versions': VERSIONS,
      '/_matrix/client/v3/login': { flows: [{ type: 'm.login.password' }] }
    }))

    const choices = await discoverLogin(homeserver.url)
    await homeserver.close()

    expect(choices.homeserverUrl).toBe(homeserver.url)
    expect(choices.sso).toBe(null)
    expect(choices.hasPassword).toBe(true)
  })

  it('says when nothing answers as a homeserver', async () => {
    const nothing = await startServer(() => ({}))

    await expect(discoverLogin(nothing.url)).rejects.toThrow(
      'homeserver_not_found'
    )
    await nothing.close()
  })

  it('says when the well-known points at something that is no homeserver', async () => {
    const server = await startServer(url => ({
      '/.well-known/matrix/client': { 'm.homeserver': { base_url: url } }
    }))

    await expect(discoverLogin(server.url)).rejects.toThrow(
      'homeserver_invalid'
    )
    await server.close()
  })

  it('refuses a homeserver in the clear, out of this machine', async () => {
    const homeserver = await startServer(() => ({
      '/_matrix/client/versions': VERSIONS,
      '/_matrix/client/v3/login': SSO_AND_PASSWORD
    }))
    // Reached by an address that is not the loopback
    const outside = homeserver.url.replace('127.0.0.1', '0.0.0.0')

    await expect(discoverLogin(outside)).rejects.toThrow('insecure_homeserver')
    await homeserver.close()
  })

  it('says when nothing answers at all', async () => {
    const closed = await startServer(() => ({}))
    await closed.close()

    await expect(discoverLogin(closed.url)).rejects.toThrow(
      'homeserver_not_found'
    )
  })

  it('says when the homeserver offers no way this app signs in with', async () => {
    const homeserver = await startServer(() => ({
      '/_matrix/client/versions': VERSIONS,
      '/_matrix/client/v3/login': { flows: [{ type: 'm.login.cas' }] }
    }))

    await expect(discoverLogin(homeserver.url)).rejects.toThrow(
      'no_supported_login'
    )
    await homeserver.close()
  })
})

describe('servesUser', () => {
  it('takes an account named after the host of the homeserver', async () => {
    await expect(
      servesUser('https://matrix.example.org', '@alice:matrix.example.org')
    ).resolves.toBe(true)
  })

  it('takes an account of a stack on this machine', async () => {
    await expect(
      servesUser('http://127.0.0.1:8008', '@alice:localhost')
    ).resolves.toBe(true)
  })

  it('refuses an account of a server that does not point there', async () => {
    await expect(
      servesUser('https://evil.example.org', '@alice:127.0.0.1:9')
    ).resolves.toBe(false)
  })

  it('refuses what is not a user id', async () => {
    await expect(
      servesUser('https://matrix.example.org', 'matrix.example.org')
    ).resolves.toBe(false)
  })
})

describe('sameHomeserver', () => {
  it('ignores the slash a well-known puts at the end', () => {
    expect(
      sameHomeserver(
        'https://matrix.example.org/',
        'https://matrix.example.org'
      )
    ).toBe(true)
    expect(
      sameHomeserver('https://matrix.example.org', 'https://evil.example.org')
    ).toBe(false)
  })
})
