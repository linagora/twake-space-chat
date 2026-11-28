/** @jest-environment jsdom */
// The start of the page, `main.tsx`, run as the browser runs it once
// `/.env.js` has set the runtime configuration on `window`.
// - #1365: the Sentry chunk is asked for only with a DSN; with one it is
//   still asked beside /config.json, not after it (D530).
// - #1360: a /config.json that never answers ends, within a time limit, on
//   a screen that says something and offers a way out, never a blank page.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import type * as TestingLibrary from '@testing-library/react'
import ts from 'typescript'

// Every test starts the page afresh (its modules too, so that the Sentry
// chunk counts per page load): Testing Library is taken with the same React
let testing: typeof TestingLibrary
const act = (callback: () => Promise<void>): Promise<void> =>
  testing.act(callback)
const screen = new Proxy({} as typeof TestingLibrary.screen, {
  get: (_target, key) => testing.screen[key as keyof typeof testing.screen]
})
const fireEvent = {
  click: (element: Element): boolean => testing.fireEvent.click(element)
}

// What the page needs and jsdom does not have, or what is not looked at
jest.mock('@linagora/twake-css/dist/utils.css', () => ({}))
jest.mock('./embedSignIn', () => ({
  isEmbedded: () => false,
  relayEmbedCallback: () => false
}))
jest.mock('./twakeSpace', () => ({
  connectTwakeSpace: () => undefined,
  connectChatOverlay: () => null
}))
jest.mock('./session', () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => children
}))
jest.mock('@/ui/App', () => ({
  App: () => <p>The app started</p>
}))
// The Sentry chunk: counts how often the page asked for it
let mockSentryChunkLoads = 0
jest.mock('@/adapters/sentry/SentryReporting', () => {
  mockSentryChunkLoads += 1
  return {
    startSentry: () => ({
      handlers: {},
      attach: () => undefined,
      setColorScheme: () => undefined
    })
  }
})

// main.tsx awaits at its top level, which the CommonJS of Jest cannot
// load: it is transpiled here and run as an async function, with the
// require of this spec (its mocks, the same folder as main.tsx)
const MAIN = ts.transpileModule(
  readFileSync(join(__dirname, 'main.tsx'), 'utf8'),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true
    }
  }
).outputText

/** Starts the page; resolves when main.tsx has run to its end. */
function startPage(): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- runs main.tsx
  const run = new Function(
    'require',
    'exports',
    'module',
    `return (async () => {\n${MAIN}\n})()`
  ) as (
    load: NodeJS.Require,
    exports: object,
    module: { exports: object }
  ) => Promise<void>
  const exports = {}
  return run(require, exports, { exports })
}

interface ConfigRequests {
  count: () => number
  answer: (body: object) => void
}

/** A /config.json that answers when told to, or never. */
function serveConfig(): ConfigRequests {
  const pending: ((response: Response) => void)[] = []
  let count = 0
  globalThis.fetch = jest.fn(
    (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      // jsdom has neither Request nor Response
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input.url
      if (!url.endsWith('/config.json')) {
        return Promise.reject(new Error(`unexpected request ${url}`))
      }
      count += 1
      return new Promise<Response>((resolve, reject) => {
        pending.push(resolve)
        init?.signal?.addEventListener('abort', () => {
          reject(new Error('aborted'))
        })
      })
    }
  ) as typeof fetch
  return {
    count: () => count,
    answer: body => {
      for (const resolve of pending.splice(0)) {
        resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve(body)
        } as Response)
      }
    }
  }
}

const flush = (): Promise<void> =>
  act(async () => {
    for (let turn = 0; turn < 20; turn += 1) await Promise.resolve()
  })

beforeEach(() => {
  jest.resetModules()
  // The pure entry: it adds no hooks from inside a test
  testing = jest.requireActual<typeof TestingLibrary>(
    '@testing-library/react/pure'
  )
  mockSentryChunkLoads = 0
  document.body.innerHTML = '<div id="root"></div>'
  // jsdom has no matchMedia, which the theme reads (as src/test/motion.ts
  // does: src/app/ specs may not import src/test/)
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  })) as never
  delete window.SENTRY_DSN
})

describe('main.tsx, the Sentry chunk (#1365, updates D530)', () => {
  it('is never asked for on a deployment with no DSN', async () => {
    window.SENTRY_DSN = ''
    const config = serveConfig()

    const started = startPage()
    await flush()
    config.answer({})
    await act(() => started)

    expect(screen.getByText('The app started')).toBeTruthy()
    expect(mockSentryChunkLoads).toBe(0)
  })

  it('is asked for with a DSN, while /config.json is still on its way', async () => {
    window.SENTRY_DSN = 'https://key@sentry.example/1'
    const config = serveConfig()

    const started = startPage()
    await flush()

    // Beside config.json, not after it (D530)
    expect(config.count()).toBe(1)
    expect(mockSentryChunkLoads).toBe(1)
    config.answer({})
    await act(() => started)
    expect(screen.getByText('The app started')).toBeTruthy()
  })
})

describe('main.tsx, a /config.json that never answers (#1360)', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('ends on a screen with a way out, not a blank page', async () => {
    serveConfig()

    void startPage()
    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_000)
    })

    const wayOut = screen.getByRole('button', {
      name: /retry|try again|reload/i
    })
    expect(wayOut).toBeTruthy()
    expect(document.getElementById('root')?.textContent.trim()).not.toBe('')
  })

  it('« Retry » asks for /config.json again, and the app starts once it answers', async () => {
    const config = serveConfig()

    void startPage()
    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_000)
    })
    const before = config.count()
    fireEvent.click(screen.getByRole('button', { name: /retry|try again/i }))
    await flush()
    expect(config.count()).toBe(before + 1)
    config.answer({})
    await act(async () => {
      await jest.advanceTimersByTimeAsync(100)
    })

    expect(screen.getByText('The app started')).toBeTruthy()
  })
})
