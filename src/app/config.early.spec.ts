/** @jest-environment jsdom */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { loadConfig } from './config'

const PUBLIC = join(__dirname, '../../public')
const page = new DOMParser().parseFromString(
  readFileSync(join(PUBLIC, 'index.html'), 'utf8'),
  'text/html'
)

const configPreloads = (): HTMLLinkElement[] =>
  [
    ...page.head.querySelectorAll<HTMLLinkElement>('link[rel="preload"]')
  ].filter(
    link =>
      new URL(link.getAttribute('href') ?? '', 'http://x/').pathname ===
      '/config.json'
  )

const headScripts = (): string[] =>
  [...page.head.querySelectorAll('script[src]')]
    .filter(script => {
      const type = script.getAttribute('type')
      return (
        (type === null || type === 'text/javascript') &&
        !script.hasAttribute('defer') &&
        !script.hasAttribute('async')
      )
    })
    .map(script => script.getAttribute('src') ?? '')
    // /.env.js is written by the container at start, not kept in public/
    .filter(src => src !== '/.env.js')

interface Request {
  url: string
  init: RequestInit | undefined
  isEarly: boolean
}

const configBody = { homeserver: 'https://hs.test/' }
const answer = (): Response =>
  ({
    ok: true,
    status: 200,
    json: () => Promise.resolve(configBody)
  }) as Response

const urlOf = (input: RequestInfo | URL): string =>
  typeof input === 'string'
    ? input
    : input instanceof URL
      ? input.href
      : input.url

async function loadPage(
  respond: (init?: RequestInit) => Promise<Response> = () =>
    Promise.resolve(answer())
): Promise<{ requests: Request[]; homeserverUrl: string }> {
  const requests: Request[] = []
  let isEarly = true
  globalThis.fetch = jest.fn((input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({ url: urlOf(input), init, isEarly })
    return respond(init)
  }) as typeof fetch
  for (const src of headScripts()) {
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the page's own script
    const script = new Function(
      readFileSync(join(PUBLIC, src), 'utf8')
    ) as () => undefined
    script()
  }
  isEarly = false
  const config = await loadConfig()
  return {
    requests: requests.filter(
      ({ url }) => new URL(url, 'http://x/').pathname === '/config.json'
    ),
    homeserverUrl: config.homeserverUrl
  }
}

const preloadCredentials = (
  link: HTMLLinkElement
): RequestCredentials | null => {
  const value = link.getAttribute('crossorigin')
  if (value === null) return null
  return value === 'use-credentials' ? 'include' : 'same-origin'
}

const globalsBefore = new Set(Object.keys(window))
afterEach(() => {
  for (const key of Object.keys(window)) {
    if (!globalsBefore.has(key)) Reflect.deleteProperty(window, key)
  }
})

describe('/config.json is asked for before the bundle runs (#1364)', () => {
  it('the head of the page asks for it, by a preload or a script', async () => {
    const { requests } = await loadPage()

    const isAskedEarly =
      configPreloads().length > 0 || requests.some(request => request.isEarly)
    expect(isAskedEarly).toBe(true)
  })

  it('a page load asks the server for it once, and the app reads that answer', async () => {
    const { requests, homeserverUrl } = await loadPage()

    const preloads = configPreloads()
    const sent = preloads.length + requests.length - (preloads.length ? 1 : 0)
    expect(sent).toBe(1)
    expect(homeserverUrl).toBe('https://hs.test')
  })

  it('a preload, if there is one, is one the fetch of the app can be served by', async () => {
    const preloads = configPreloads()
    if (preloads.length === 0) return

    const { requests } = await loadPage()
    const late = requests.filter(request => !request.isEarly)
    const [preload] = preloads
    expect(preloads).toHaveLength(1)
    expect(preload?.getAttribute('as')).toBe('fetch')
    expect(late).toHaveLength(1)
    const init = late[0]?.init ?? {}
    expect(preload && preloadCredentials(preload)).toBe(
      init.credentials ?? 'same-origin'
    )
    expect(['no-store', 'reload', 'no-cache']).not.toContain(init.cache)
  })

  it('an early request that failed leaves the app with a configuration', async () => {
    let calls = 0
    const { homeserverUrl } = await loadPage(() => {
      calls += 1
      return calls === 1
        ? Promise.reject(new TypeError('network'))
        : Promise.resolve(answer())
    })

    expect(typeof homeserverUrl).toBe('string')
  })
})

describe('a /config.json that never answers (#1360)', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('loadConfig gives up within a time limit instead of waiting forever', async () => {
    globalThis.fetch = jest.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new Error('aborted'))
          })
        })
    ) as typeof fetch
    let isSettled = false

    void loadConfig()
      .catch(() => null)
      .finally(() => {
        isSettled = true
      })
    await jest.advanceTimersByTimeAsync(30_000)

    expect(isSettled).toBe(true)
  })

  it('gives up too when the answer starts but its body never arrives', async () => {
    const headersOnly = (init?: RequestInit): Promise<Response> =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(new Error('aborted'))
            })
          })
      } as Response)
    let isSettled = false

    void loadPage(headersOnly)
      .catch(() => null)
      .finally(() => {
        isSettled = true
      })
    await jest.advanceTimersByTimeAsync(30_000)

    expect(isSettled).toBe(true)
  })
})
