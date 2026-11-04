/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'
import { I18n } from 'twake-i18n'

import { EmojiPickerPanel } from './lazyPanels'

const theme = createTheme({ cssVariables: true })

const sizeOf = (
  element: Element
): { width: string; height: string; padding: string } => {
  const { width, height, padding } = getComputedStyle(element)
  return { width, height, padding }
}

// A popover is placed once, when it opens: while the chunk of the picker loads,
// its content must already take the room of the picker, or the popover opens
// past the edge of the screen. Layout itself is proved by the e2e test
test('the emoji picker takes its full size while its chunk loads', async () => {
  const { container } = render(
    <I18n
      lang="en"
      defaultLang="en"
      dictRequire={() => ({})}
      polyglot={null}
      context={null}
    >
      <ThemeProvider theme={theme}>
        <EmojiPickerPanel label="Emojis" labelFor={e => e} onPick={jest.fn()} />
      </ThemeProvider>
    </I18n>
  )

  const loading = container.firstElementChild
  if (!loading) throw new Error('nothing holds the room of the picker')
  const reserved = sizeOf(loading)
  expect(reserved.width).toBe('352px')
  expect(reserved.height).toContain('552px')

  expect(sizeOf(await screen.findByTestId('emoji-picker'))).toEqual(reserved)
})

const CHUNKS = [
  './calls/CallView',
  './PollDialog',
  './SpaceLanding',
  './CreatePage',
  './CreateRoomScreen',
  './RoomPdfViewer',
  './RoomImageViewer',
  './EmojiPickerPanel'
]

/** Each chunk tells when it is fetched; those of `failing` fail to load. */
const prefetchWatching = async (
  failing: readonly string[] = []
): Promise<{ prefetch: () => () => void; fetched: string[] }> => {
  const fetched: string[] = []
  jest.resetModules()
  for (const chunk of CHUNKS)
    jest.doMock(chunk, () => {
      if (failing.includes(chunk)) throw new Error('chunk not found')
      fetched.push(chunk)
      return {}
    })
  const { prefetchPanels } = await import('./lazyPanels')
  return { prefetch: prefetchPanels, fetched }
}

/** A browser with idle callbacks; `idle` says the browser has time now. */
const withIdleCallbacks = (): {
  idle: () => void
  options: () => IdleRequestOptions | undefined
} => {
  const waiting = new Map<number, () => void>()
  let lastOptions: IdleRequestOptions | undefined
  globalThis.requestIdleCallback = (run, options) => {
    lastOptions = options
    const handle = waiting.size + 1
    waiting.set(handle, () => {
      run({ didTimeout: false, timeRemaining: () => 50 })
    })
    return handle
  }
  globalThis.cancelIdleCallback = handle => {
    waiting.delete(handle)
  }
  return {
    idle: () => {
      for (const run of waiting.values()) run()
      waiting.clear()
    },
    options: () => lastOptions
  }
}

afterEach(() => {
  jest.useRealTimers()
  for (const chunk of CHUNKS) jest.dontMock(chunk)
  Reflect.deleteProperty(globalThis, 'requestIdleCallback')
  Reflect.deleteProperty(globalThis, 'cancelIdleCallback')
})

test('without idle callbacks, the chunks are fetched two seconds later', async () => {
  const { prefetch, fetched } = await prefetchWatching()
  jest.useFakeTimers()

  prefetch()
  await jest.advanceTimersByTimeAsync(1999)
  expect(fetched).toEqual([])

  await jest.advanceTimersByTimeAsync(1)
  expect(fetched).toEqual(expect.arrayContaining(CHUNKS))
})

test('without idle callbacks, leaving before the delay fetches nothing', async () => {
  const { prefetch, fetched } = await prefetchWatching()
  jest.useFakeTimers()

  prefetch()()
  await jest.advanceTimersByTimeAsync(2000)

  expect(fetched).toEqual([])
})

test('the chunks are fetched once the browser is idle, five seconds at most', async () => {
  const browser = withIdleCallbacks()
  const { prefetch, fetched } = await prefetchWatching()
  jest.useFakeTimers()

  prefetch()
  expect(browser.options()).toEqual({ timeout: 5000 })
  await jest.advanceTimersByTimeAsync(60_000)
  expect(fetched).toEqual([])

  browser.idle()
  await jest.advanceTimersByTimeAsync(0)
  expect(fetched).toEqual(expect.arrayContaining(CHUNKS))
})

test('leaving before the browser is idle fetches nothing', async () => {
  const browser = withIdleCallbacks()
  const { prefetch, fetched } = await prefetchWatching()
  jest.useFakeTimers()

  prefetch()()
  browser.idle()
  await jest.advanceTimersByTimeAsync(0)

  expect(fetched).toEqual([])
})

test('a chunk that fails to load leaves the others fetched', async () => {
  const { prefetch, fetched } = await prefetchWatching(['./PollDialog'])
  jest.useFakeTimers()

  prefetch()
  await jest.advanceTimersByTimeAsync(2000)

  expect(fetched).toEqual(
    expect.arrayContaining(CHUNKS.filter(chunk => chunk !== './PollDialog'))
  )
  expect(fetched).not.toContain('./PollDialog')
})
