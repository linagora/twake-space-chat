/** @jest-environment jsdom */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { transformSync } from '@swc/core'
import type * as TestingLibrary from '@testing-library/react'

let testing: typeof TestingLibrary
const act = (callback: () => Promise<void>): Promise<void> =>
  testing.act(callback)
const screen = new Proxy({} as typeof TestingLibrary.screen, {
  get: (_target, key) => testing.screen[key as keyof typeof testing.screen]
})
const fireEvent = {
  click: (element: Element): boolean => testing.fireEvent.click(element)
}

jest.mock('@linagora/twake-css/dist/utils.css', () => ({}))
jest.mock('./embedSignIn', () => ({
  isEmbedded: () => false,
  isSpaceEmbed: () => false,
  relayEmbedCallback: () => false
}))
let mockSpaceLinks = 0
jest.mock('./twakeSpace', () => ({
  connectTwakeSpace: () => {
    mockSpaceLinks += 1
  },
  connectChatOverlay: () => null
}))
let mockTeamsPage: 'tab' | 'sign-in window' | null = null
let mockKeyboardWatches = 0
jest.mock('./teamsTab', () => ({
  startTeamsTab: () => Promise.resolve(),
  findHostLanguage: () => 'en',
  isTeamsTab: () => mockTeamsPage === 'tab',
  isHosted: () => mockTeamsPage === 'tab',
  relayTeamsWindow: () => Promise.resolve(mockTeamsPage === 'sign-in window'),
  stayAboveTeamsKeyboard: () => {
    mockKeyboardWatches += 1
    return Promise.resolve()
  },
  withTeamsTenant: (config: object) => Promise.resolve(config)
}))
let mockEarlyLoads: string[] = []
jest.mock('@/ui/signedInPanel', () => ({
  preloadSignedIn: () => mockEarlyLoads.push('signed-in screens')
}))
jest.mock('@/adapters/browser/workerFiles', () => ({
  fetchWorkerFiles: () => mockEarlyLoads.push('worker files')
}))
jest.mock('./sharedSession', () => ({
  connectSharedSession: () => {
    mockEarlyLoads.push('worker')
    return null
  }
}))
jest.mock('./session', () => ({
  CALLBACK_PATH: '/callback',
  SessionProvider: ({ children }: { children: React.ReactNode }) => children
}))
jest.mock('@/ui/App', () => ({
  App: () => <p>The app started</p>
}))
let mockSentryChunkLoads = 0
let mockSentryChunkHangs = false
jest.mock('@/adapters/sentry/SentryReporting', () => {
  mockSentryChunkLoads += 1
  if (mockSentryChunkHangs) {
    return { __esModule: true, then: () => undefined }
  }
  return {
    startSentry: () => ({
      handlers: {},
      attach: () => undefined,
      setColorScheme: () => undefined
    })
  }
})

const MAIN = transformSync(readFileSync(join(__dirname, 'main.tsx'), 'utf8'), {
  filename: 'main.tsx',
  jsc: {
    parser: { syntax: 'typescript', tsx: true },
    target: 'es2022',
    transform: { react: { runtime: 'automatic' } }
  },
  module: { type: 'commonjs' }
}).code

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

function serveConfig(): ConfigRequests {
  const pending: ((response: Response) => void)[] = []
  let count = 0
  globalThis.fetch = jest.fn(
    (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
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
  testing = jest.requireActual<typeof TestingLibrary>(
    '@testing-library/react/pure'
  )
  mockSentryChunkLoads = 0
  mockSentryChunkHangs = false
  mockSpaceLinks = 0
  mockKeyboardWatches = 0
  mockTeamsPage = null
  mockEarlyLoads = []
  localStorage.clear()
  window.history.replaceState(null, '', '/')
  document.body.innerHTML = '<div id="root"></div>'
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

    expect(config.count()).toBe(1)
    expect(mockSentryChunkLoads).toBe(1)
    config.answer({})
    await act(() => started)
    expect(screen.getByText('The app started')).toBeTruthy()
  })
})

describe('main.tsx, what a start of the session will load', () => {
  const EARLY = ['signed-in screens', 'worker files', 'worker']

  it.each([
    [
      'an account known on this device',
      (): void => {
        localStorage.setItem('twake-chat.matrix.device-id:@me:hs.test', 'DEV')
      }
    ],
    [
      'the return from the sign-in',
      (): void => {
        window.history.replaceState(null, '', '/callback?loginToken=t')
      }
    ],
    [
      'the tab of Teams, which signs in by itself',
      (): void => {
        mockTeamsPage = 'tab'
      }
    ]
  ])('is asked for before /config.json answers: %s', async (_what, arrive) => {
    arrive()
    const config = serveConfig()

    const started = startPage()
    await flush()

    expect(config.count()).toBe(1)
    expect(mockEarlyLoads).toEqual(EARLY)
    config.answer({})
    await act(() => started)
  })

  it('costs nothing to a page where nobody signed in', async () => {
    localStorage.setItem('twake-chat.display', '{}')
    const config = serveConfig()

    const started = startPage()
    await flush()
    config.answer({})
    await act(() => started)

    expect(mockEarlyLoads).toEqual([])
  })
})

describe('main.tsx, a page Microsoft Teams opened', () => {
  it.each([
    ['a browser looks for Twake Space around the page', null, 1, 0],
    [
      'the tab does not take Teams for Twake Space, and stays above the keyboard',
      'tab',
      0,
      1
    ]
  ] as const)('%s', async (_what, page, spaceLinks, keyboardWatches) => {
    mockTeamsPage = page
    const config = serveConfig()

    const started = startPage()
    await flush()
    config.answer({})
    await act(() => started)

    expect(screen.getByText('The app started')).toBeTruthy()
    expect(mockSpaceLinks).toBe(spaceLinks)
    expect(mockKeyboardWatches).toBe(keyboardWatches)
  })

  it('a page of the sign-in window starts no app', async () => {
    mockTeamsPage = 'sign-in window'
    const config = serveConfig()

    void startPage()
    await flush()

    expect(config.count()).toBe(0)
    expect(mockEarlyLoads).toEqual([])
    expect(document.getElementById('root')?.textContent).toBe('')
  })
})

describe('main.tsx, « Retry » while it waits again (#1360)', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  async function retryOnce(): Promise<void> {
    serveConfig()
    void startPage()
    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_000)
    })
    fireEvent.click(screen.getByRole('button', { name: /retry|try again/i }))
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1_000)
    })
  }

  it('while it retries, the screen stays and says it is retrying', async () => {
    await retryOnce()

    const root = document.getElementById('root')
    expect(root?.textContent.trim()).not.toBe('')
    const status =
      screen.queryByRole('progressbar') ?? screen.queryByRole('status')
    const button = screen.queryByRole('button', { name: /retry/i })
    const isButtonBusy =
      button !== null &&
      ((button as HTMLButtonElement).disabled ||
        button.getAttribute('aria-disabled') === 'true')
    const statusName =
      status?.getAttribute('aria-label') ?? status?.textContent ?? ''
    expect(isButtonBusy || statusName.trim() !== '').toBe(true)
  })

  it('while it retries, the focus stays inside the screen, not on the page body', async () => {
    await retryOnce()

    const root = document.getElementById('root')
    expect(document.activeElement).not.toBe(document.body)
    expect(root?.contains(document.activeElement)).toBe(true)
  })

  it('a retry that fails again brings the Retry screen back', async () => {
    await retryOnce()
    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_000)
    })

    const retry = screen.getByRole('button', { name: /retry|try again/i })
    expect((retry as HTMLButtonElement).disabled).toBe(false)
  })
})

describe('main.tsx, a Sentry chunk that never arrives', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('the app starts anyway after a bounded wait, never a blank page', async () => {
    window.SENTRY_DSN = 'https://key@sentry.example/1'
    mockSentryChunkHangs = true
    const config = serveConfig()

    void startPage()
    await flush()
    config.answer({})
    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_000)
    })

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
