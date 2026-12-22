/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react'

import { TwakeMuiThemeProvider } from '@linagora/twake-mui'
import { I18n } from 'twake-i18n'

import { ACCESSIBLE_THEME } from '@/app/theme'

import { EmojiPickerPanel } from './lazyPanels'

const sizeOf = (
  element: Element
): { width: string; height: string; padding: string } => {
  const { width, height, padding } = getComputedStyle(element)
  return { width, height, padding }
}

test('the emoji picker takes its full size while its chunk loads', async () => {
  const { container } = render(
    <I18n
      lang="en"
      defaultLang="en"
      dictRequire={() => ({})}
      polyglot={null}
      context={null}
    >
      <TwakeMuiThemeProvider themeOptions={ACCESSIBLE_THEME}>
        <EmojiPickerPanel label="Emojis" labelFor={e => e} onPick={jest.fn()} />
      </TwakeMuiThemeProvider>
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

const EMOJI_DATA = ['en', 'fr', 'de', 'es', 'it', 'ru', 'vi'].map(
  lang => `emojibase-data/${lang}/compact.json`
)

const prefetchWatching = async (
  failing: readonly string[] = []
): Promise<{ prefetch: (lang?: string) => () => void; fetched: string[] }> => {
  const fetched: string[] = []
  jest.resetModules()
  for (const data of EMOJI_DATA)
    jest.doMock(data, () => {
      fetched.push(data)
      return []
    })
  for (const chunk of CHUNKS)
    jest.doMock(chunk, () => {
      if (failing.includes(chunk)) throw new Error('chunk not found')
      fetched.push(chunk)
      return {}
    })
  const { prefetchPanels } = await import('./lazyPanels')
  return { prefetch: prefetchPanels, fetched }
}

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
  for (const chunk of [...CHUNKS, ...EMOJI_DATA]) jest.dontMock(chunk)
  Reflect.deleteProperty(navigator, 'connection')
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

const emojiDataOf = (fetched: readonly string[]): string[] =>
  fetched.filter(file => EMOJI_DATA.includes(file))

test('the emoji names of the language of the app are fetched once the browser is idle', async () => {
  const browser = withIdleCallbacks()
  const { prefetch, fetched } = await prefetchWatching()
  jest.useFakeTimers()

  prefetch('fr-FR')
  await jest.advanceTimersByTimeAsync(60_000)
  expect(emojiDataOf(fetched)).toEqual([])

  browser.idle()
  await jest.advanceTimersByTimeAsync(0)
  expect(emojiDataOf(fetched)).toEqual(['emojibase-data/fr/compact.json'])
})

test('without idle callbacks, the emoji names are fetched two seconds later', async () => {
  const { prefetch, fetched } = await prefetchWatching()
  jest.useFakeTimers()

  prefetch('de')
  await jest.advanceTimersByTimeAsync(1999)
  expect(emojiDataOf(fetched)).toEqual([])

  await jest.advanceTimersByTimeAsync(1)
  expect(emojiDataOf(fetched)).toEqual(['emojibase-data/de/compact.json'])
})

test('a language without emoji names of its own fetches the English ones', async () => {
  const { prefetch, fetched } = await prefetchWatching()
  jest.useFakeTimers()

  prefetch('pt-BR')
  await jest.advanceTimersByTimeAsync(2000)

  expect(emojiDataOf(fetched)).toEqual(['emojibase-data/en/compact.json'])
})

test('leaving before the browser is idle fetches no emoji names', async () => {
  const browser = withIdleCallbacks()
  const { prefetch, fetched } = await prefetchWatching()
  jest.useFakeTimers()

  prefetch('fr')()
  browser.idle()
  await jest.advanceTimersByTimeAsync(0)

  expect(fetched).toEqual([])
})

test('a change of language fetches the emoji names of the new one, the chunks once', async () => {
  const browser = withIdleCallbacks()
  const { prefetch, fetched } = await prefetchWatching()
  jest.useFakeTimers()

  prefetch('fr')
  browser.idle()
  await jest.advanceTimersByTimeAsync(0)
  prefetch('de')
  browser.idle()
  await jest.advanceTimersByTimeAsync(0)

  expect(emojiDataOf(fetched)).toEqual([
    'emojibase-data/fr/compact.json',
    'emojibase-data/de/compact.json'
  ])
  for (const chunk of CHUNKS)
    expect(fetched.filter(file => file === chunk)).toEqual([chunk])
})

const withConnection = (connection: { saveData: boolean }): void => {
  Object.defineProperty(navigator, 'connection', {
    value: connection,
    configurable: true
  })
}

test('a browser that saves data fetches nothing ahead once idle', async () => {
  withConnection({ saveData: true })
  const browser = withIdleCallbacks()
  const { prefetch, fetched } = await prefetchWatching()
  jest.useFakeTimers()

  prefetch('fr')
  browser.idle()
  await jest.advanceTimersByTimeAsync(60_000)

  expect(fetched).toEqual([])
})

test('a browser that saves data, without idle callbacks, fetches nothing ahead', async () => {
  withConnection({ saveData: true })
  const { prefetch, fetched } = await prefetchWatching()
  jest.useFakeTimers()

  prefetch('fr')
  await jest.advanceTimersByTimeAsync(60_000)

  expect(fetched).toEqual([])
})

test('a browser that does not save data still fetches the chunks ahead', async () => {
  withConnection({ saveData: false })
  const { prefetch, fetched } = await prefetchWatching()
  jest.useFakeTimers()

  prefetch('fr')
  await jest.advanceTimersByTimeAsync(2000)

  expect(fetched).toEqual(expect.arrayContaining(CHUNKS))
})
