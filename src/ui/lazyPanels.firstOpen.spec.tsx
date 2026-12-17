/** @jest-environment jsdom */
import type * as Rtl from '@testing-library/react'
import type * as ReactTypes from 'react'
import { type ReactElement } from 'react'

const PICKER = 'picker-content'
const mounts = { count: 0 }
let cleanUp: () => void = () => undefined

const fakePickerChunk = (): Record<string, unknown> => {
  const { useEffect, useState } = jest.requireActual<typeof ReactTypes>('react')
  return {
    EmojiPickerPanel: (): ReactElement => {
      const [picked, setPicked] = useState(0)
      useEffect(() => {
        mounts.count += 1
      }, [])
      return (
        <button
          data-testid={PICKER}
          onClick={() => {
            setPicked(n => n + 1)
          }}
        >
          picked {picked}
        </button>
      )
    }
  }
}

interface World {
  openPicker: () => { rerender: () => void; container: HTMLElement }
  prefetchEnds: () => Promise<void>
  addedWhileOpening: () => string[]
  screen: typeof Rtl.screen
  fireEvent: typeof Rtl.fireEvent
}

const loadWorld = async (
  chunk: () => Record<string, unknown> = fakePickerChunk
): Promise<World> => {
  jest.resetModules()
  process.env.RTL_SKIP_AUTO_CLEANUP = 'true'
  mounts.count = 0
  jest.doMock('./EmojiPickerPanel', chunk)
  const { render, screen, fireEvent, cleanup } =
    await import('@testing-library/react')
  cleanUp = cleanup
  const { createTheme, ThemeProvider } = await import('@linagora/twake-mui')
  const { I18n } = await import('twake-i18n')
  const { EmojiPickerPanel, prefetchPanels } = await import('./lazyPanels')
  const theme = createTheme({ cssVariables: true })
  const added: string[] = []
  const panel = (tick: number): ReactElement => (
    <I18n
      lang="en"
      defaultLang="en"
      dictRequire={() => ({})}
      polyglot={null}
      context={null}
    >
      <ThemeProvider theme={theme}>
        <div data-tick={tick} data-testid="host">
          <EmojiPickerPanel
            label="Emojis"
            labelFor={e => e}
            onPick={jest.fn()}
          />
        </div>
      </ThemeProvider>
    </I18n>
  )
  return {
    openPicker: () => {
      let tick = 0
      const view = render(panel(tick))
      return {
        container: view.container,
        rerender: () => {
          tick += 1
          view.rerender(panel(tick))
        }
      }
    },
    prefetchEnds: async () => {
      jest.useFakeTimers()
      prefetchPanels()
      await jest.advanceTimersByTimeAsync(2000)
      jest.useRealTimers()
    },
    addedWhileOpening: () => added,
    screen,
    fireEvent
  }
}

const watchCommits = (): { added: string[]; stop: () => void } => {
  const added: string[] = []
  const inHost = (node: Node): boolean =>
    node instanceof HTMLElement &&
    (node.dataset.testid === 'host' ||
      node.closest('[data-testid="host"]') !== null)
  const observer = new MutationObserver(records => {
    for (const record of records)
      for (const node of record.addedNodes) {
        if (!(node instanceof HTMLElement) || !inHost(node)) continue
        const host = node.dataset.testid === 'host' ? node : null
        if (host && !host.firstElementChild) continue
        added.push(
          node.querySelector(`[data-testid="${PICKER}"]`) ||
            node.dataset.testid === PICKER
            ? 'content'
            : 'placeholder'
        )
      }
  })
  observer.observe(document.body, { childList: true, subtree: true })
  return {
    added,
    stop: () => {
      observer.disconnect()
    }
  }
}

afterEach(() => {
  cleanUp()
  jest.useRealTimers()
  jest.dontMock('./EmojiPickerPanel')
})

test('a panel already fetched shows its content at its first opening, with no placeholder in between', async () => {
  const world = await loadWorld()
  await world.prefetchEnds()
  await new Promise(resolve => setTimeout(resolve, 50))

  const first = watchCommits()
  const { container } = world.openPicker()
  await world.screen.findByTestId(PICKER)
  await new Promise(resolve => setTimeout(resolve, 400))
  first.stop()

  expect(container.querySelector(`[data-testid="${PICKER}"]`)).not.toBeNull()
  expect(first.added).not.toContain('placeholder')
})

test('a panel already fetched is on screen as soon as it is rendered', async () => {
  const world = await loadWorld()
  await world.prefetchEnds()

  world.openPicker()

  expect(world.screen.queryByTestId(PICKER)).not.toBeNull()
})

test('a panel not fetched yet shows its placeholder, then its content', async () => {
  const world = await loadWorld()

  const commits = watchCommits()
  const { container } = world.openPicker()
  expect(world.screen.queryByTestId(PICKER)).toBeNull()
  expect(container.querySelector('[data-testid="host"] > *')).not.toBeNull()

  await world.screen.findByTestId(PICKER)
  commits.stop()
  expect(commits.added).toContain('content')
})

test('a browser that saves data fetches nothing ahead: the placeholder shows, then the content', async () => {
  Object.defineProperty(navigator, 'connection', {
    value: { saveData: true },
    configurable: true
  })
  try {
    const world = await loadWorld()
    await world.prefetchEnds()

    world.openPicker()
    expect(world.screen.queryByTestId(PICKER)).toBeNull()
    await world.screen.findByTestId(PICKER)
  } finally {
    Reflect.deleteProperty(navigator, 'connection')
  }
})

test('a chunk whose prefetch failed is fetched again at its first opening', async () => {
  let attempts = 0
  const world = await loadWorld(() => {
    attempts += 1
    if (attempts === 1) throw new Error('Loading chunk failed')
    return fakePickerChunk()
  })
  await world.prefetchEnds()
  expect(attempts).toBe(1)

  world.openPicker()

  expect(await world.screen.findByTestId(PICKER)).not.toBeNull()
  expect(attempts).toBe(2)
})

test('a panel already fetched is mounted once, and keeps its state when its parent renders again', async () => {
  const world = await loadWorld()
  await world.prefetchEnds()

  const { rerender } = world.openPicker()
  const button = await world.screen.findByTestId(PICKER)
  world.fireEvent.click(button)
  rerender()
  rerender()

  expect((await world.screen.findByTestId(PICKER)).textContent).toBe('picked 1')
  expect(mounts.count).toBe(1)
})

test('a panel open before its chunk was fetched keeps its state when the prefetch ends', async () => {
  const world = await loadWorld()

  const { rerender } = world.openPicker()
  world.fireEvent.click(await world.screen.findByTestId(PICKER))
  await world.prefetchEnds()
  rerender()

  expect((await world.screen.findByTestId(PICKER)).textContent).toBe('picked 1')
  expect(mounts.count).toBe(1)
})
