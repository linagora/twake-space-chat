import { createClient } from 'matrix-js-sdk'

import { MatrixPresence } from './MatrixPresence'

const FIELD = 'app.twake.chat.do_not_disturb'
const BOB = '@bob:localhost'

interface Homeserver {
  presence: MatrixPresence
  fields: Map<string, unknown>
  notFound: string[]
  profileReads: string[]
}

// The real SDK client, since the bug is in what it caches: only the network is faked
function homeserver(): Homeserver {
  const fields = new Map<string, unknown>()
  const notFound: string[] = []
  const profileReads: string[] = []

  const answer = (path: string): [number, unknown] => {
    if (path.endsWith('/versions')) {
      return [
        200,
        {
          versions: ['v1.16'],
          unstable_features: { 'uk.tcpip.msc4133.stable': true }
        }
      ]
    }
    if (path.endsWith(`/presence/${BOB}/status`)) {
      return [200, { presence: 'unavailable', last_active_ago: 1000 }]
    }
    const [, userId, key] = /\/profile\/([^/]+)(?:\/([^/]+))?$/.exec(path) ?? []
    if (userId === BOB) {
      profileReads.push(path)
      const profile = { displayname: 'Bob', ...Object.fromEntries(fields) }
      if (key === undefined) return [200, profile]
      if (fields.has(key)) return [200, { [key]: fields.get(key) }]
      return [404, { errcode: 'M_NOT_FOUND' }]
    }
    return [404, { errcode: 'M_UNRECOGNIZED' }]
  }

  const fetchFn = (input: RequestInfo | URL): Promise<Response> => {
    const url = input instanceof Request ? input.url : input.toString()
    const path = decodeURIComponent(new URL(url).pathname)
    const [status, body] = answer(path)
    if (status === 404) notFound.push(path)
    // eslint-disable-next-line no-restricted-syntax -- jsdom has no Response
    return Promise.resolve({
      ok: status < 300,
      status,
      headers: new Headers({ 'Content-Type': 'application/json' }),
      text: () => Promise.resolve(JSON.stringify(body)),
      json: () => Promise.resolve(body)
    } as Response)
  }

  const client = createClient({
    baseUrl: 'https://matrix.localhost',
    userId: '@me:localhost',
    accessToken: 'token',
    fetchFn
  })
  return {
    presence: new MatrixPresence(client),
    fields,
    notFound,
    profileReads
  }
}

describe('MatrixPresence on the SDK client, Do not disturb of a person', () => {
  it('no longer says it once the person turned it off and is merely away', async () => {
    const server = homeserver()
    server.fields.set(FIELD, true)
    expect(await server.presence.fetchPresence(BOB)).toMatchObject({
      isAway: true,
      isDoNotDisturb: true
    })

    server.fields.delete(FIELD)

    expect(await server.presence.fetchPresence(BOB)).toMatchObject({
      isAway: true,
      isDoNotDisturb: false
    })
  })

  it('reads an away person who has no field without any request answered 404', async () => {
    const server = homeserver()

    expect(await server.presence.fetchPresence(BOB)).toMatchObject({
      isDoNotDisturb: false
    })

    expect(server.profileReads).not.toEqual([])
    expect(server.notFound).toEqual([])
  })
})
