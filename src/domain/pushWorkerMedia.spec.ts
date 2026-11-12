import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import '../../public/media-auth.js'

type Handler = (event: object) => void

const source = readFileSync(join(__dirname, '../../public/push-sw.js'), 'utf8')

/** What the worker reads from its global scope: the shared helpers and the events. */
interface FakeWorkerScope {
  importScripts: () => void
  addEventListener: (type: string, handler: Handler) => void
  clients: { matchAll: () => Promise<never[]> }
  planMediaRequest: unknown
  applyMediaTokenMessage: unknown
  thumbnailCacheKey: unknown
  thumbnailStoreName: unknown
  isCacheableThumbnail: unknown
}

interface Answer {
  type: string
  status: number
  body?: string
}

/** A helper `media-auth.js` put on the global scope, by name. */
const shared = (name: string): unknown => Reflect.get(globalThis, name)

class FakeResponse {
  static error(): FakeResponse {
    return new FakeResponse('error', 0)
  }
  constructor(
    readonly body: string,
    readonly status: number
  ) {}
  get type(): string {
    return this.status === 0 ? 'error' : 'basic'
  }
  clone(): FakeResponse {
    return new FakeResponse(this.body, this.status)
  }
}

const THUMBNAIL =
  'https://matrix.test/_matrix/client/v1/media/thumbnail/matrix.test/abc'

/** The worker as it is, the browser around it standing in; returns what a thumbnail request resolves to. */
function request(
  fetchImpl: () => Promise<unknown>,
  cached?: unknown
): Promise<Answer> {
  const handlers = new Map<string, Handler>()
  const self: FakeWorkerScope = {
    importScripts: () => undefined,
    addEventListener: (type: string, handler: Handler) => {
      handlers.set(type, handler)
    },
    planMediaRequest: shared('planMediaRequest'),
    applyMediaTokenMessage: shared('applyMediaTokenMessage'),
    thumbnailCacheKey: shared('thumbnailCacheKey'),
    thumbnailStoreName: shared('thumbnailStoreName'),
    isCacheableThumbnail: shared('isCacheableThumbnail'),
    clients: { matchAll: () => Promise.resolve([]) }
  }
  const caches = {
    open: () =>
      Promise.resolve({
        match: () => Promise.resolve(cached),
        put: () => Promise.resolve(),
        keys: () => Promise.resolve([]),
        delete: () => Promise.resolve(true)
      })
  }
  // eslint-disable-next-line @typescript-eslint/no-implied-eval, no-new-func -- the worker has no module to import
  const run = new Function(
    'self',
    'caches',
    'fetch',
    'Response',
    'Headers',
    source
  ) as (...args: unknown[]) => void
  run(self, caches, fetchImpl, FakeResponse, Headers)
  // A tab told the worker whose token this is, so the thumbnail store is open
  handlers.get('message')?.({
    data: {
      type: 'twake-chat.media-token',
      origin: 'https://matrix.test',
      token: 'secret',
      userId: '@a:matrix.test'
    }
  })
  let given: Promise<unknown> | undefined
  handlers.get('fetch')?.({
    request: {
      url: THUMBNAIL,
      method: 'GET',
      headers: new Headers()
    },
    respondWith: (promise: Promise<unknown>) => {
      given = promise
    }
  })
  return (given ??
    Promise.reject(new Error('respondWith not called'))) as Promise<Answer>
}

describe('the service worker answering a media request', () => {
  it('a network failure gives the page a network error, never a rejection', async () => {
    const answer = await request(() =>
      Promise.reject(new TypeError('Failed to fetch'))
    )

    expect(answer.type).toBe('error')
  })

  it('a successful fetch is given to the page as it is', async () => {
    const ok = new FakeResponse('bytes', 200)
    const answer = await request(() => Promise.resolve(ok))

    expect(answer).toBe(ok)
  })

  it('a cached thumbnail is returned without asking the network', async () => {
    const hit = new FakeResponse('cached', 200)
    const fetchImpl = jest.fn(() => Promise.reject(new TypeError('offline')))
    const answer = await request(fetchImpl, hit)

    expect(answer.status).toBe(200)
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
