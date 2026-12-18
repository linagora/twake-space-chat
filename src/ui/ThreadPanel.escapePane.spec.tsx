/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { type ReactElement, useEffect, useState } from 'react'
import type * as ReactModule from 'react'

import type * as Mui from '@linagora/twake-mui'

import { CallWindow } from '@/ds/CallWindow/CallWindow'
import { ChatShell } from '@/ds/ChatShell/ChatShell'
import { FloatingWindowStack } from '@/ds/FloatingWindow/FloatingWindow'
import { aMessage } from '@/test/builders'
import type * as Mocks from '@/test/chatPaneMocks'
import { renderWithTheme } from '@/test/renderWithTheme'
import { setShellViewport } from '@/test/shellViewport'

import { ThreadPanel } from './ThreadPanel'

jest.setTimeout(60_000)
const SOON = { timeout: 20_000 }

jest.mock(
  'react-router',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').routerMock
)
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: {
      openAssistantPanel: null,
      tracking: { trackUiAction: jest.fn() },
      threads: {
        fetchThreadResolution: () =>
          Promise.resolve({ isResolved: false, canChange: true }),
        fetchThreadFollow: () =>
          Promise.resolve({ isFollowing: true, isMuted: false }),
        fetchThreadMessages: () =>
          Promise.resolve([aMessage({ id: '$t', text: 'Lunch on Friday?' })])
      }
    },
    accountKey: 'account'
  })
}))
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual<object>('@tanstack/react-query'),
  useQuery: ({ queryFn }: { queryFn?: () => unknown }) => {
    const [data, setData] = useState<unknown>(undefined)
    useEffect(() => {
      void Promise.resolve()
        .then(() => queryFn?.())
        .then(setData, () => undefined)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
    return { data }
  },
  useQueryClient: () => ({
    setQueryData: () => undefined,
    invalidateQueries: () => Promise.resolve()
  })
}))
jest.mock('./PinnedBar', () => ({ PinnedBar: () => null }))
jest.mock('./ThreadConversation', () => {
  const react = jest.requireActual<typeof ReactModule>('react')
  const mui = jest.requireActual<typeof Mui>('@linagora/twake-mui')
  return {
    ThreadConversation: () => {
      const [isAsking, setIsAsking] = react.useState(false)
      return (
        <>
          <input aria-label="Reply in thread" />
          <button
            type="button"
            onClick={() => {
              setIsAsking(true)
            }}
          >
            Report
          </button>
          <mui.Dialog
            open={isAsking}
            onClose={() => {
              setIsAsking(false)
            }}
          >
            <mui.DialogTitle>Report this message?</mui.DialogTitle>
            <button type="button">Send the report</button>
          </mui.Dialog>
        </>
      )
    }
  }
})

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
    configurable: true,
    get(this: HTMLElement) {
      return this.parentNode
    }
  })
})

const labels = { start: 'Conversations', main: 'Conversation', end: 'Details' }

type Where = 'expanded' | 'open' | 'folded'

function Screen({ thread }: { thread: Where }): ReactElement {
  const [hasDetails, setHasDetails] = useState(true)
  const [where, setWhere] = useState<Where>(thread)
  const panel = (
    <ThreadPanel
      roomId="!r:x"
      threadId="$t"
      isExpanded={where === 'expanded'}
      isFolded={where === 'folded'}
      onToggleExpanded={() => {
        setWhere(now => (now === 'expanded' ? 'open' : 'expanded'))
      }}
      onToggleFolded={() => {
        setWhere(now => (now === 'folded' ? 'open' : 'folded'))
      }}
      onLeaveExpanded={() => {
        setWhere('folded')
      }}
      onClose={() => undefined}
      onOpenProfile={() => undefined}
      onOpenRoom={() => undefined}
    />
  )
  return (
    <>
      <ChatShell
        labels={labels}
        start={<span>list</span>}
        main={
          where === 'expanded' ? panel : <input aria-label="Write a message" />
        }
        end={hasDetails ? <input aria-label="Search the details" /> : undefined}
        onEndClose={() => {
          setHasDetails(false)
        }}
      />
      <FloatingWindowStack>
        {where === 'expanded' ? null : panel}
      </FloatingWindowStack>
      <CallWindow
        title="Call in General"
        menuLabel="Move and resize"
        menuIcon={<span />}
        actions={[]}
        rect={{ x: 100, y: 100, width: 420, height: 340 }}
        onDrag={({ from }) => from}
        onDone={() => undefined}
      >
        <button type="button">Mute the microphone</button>
      </CallWindow>
    </>
  )
}

async function renderScreen(
  thread: Where,
  viewport: 'floating' | 'docked' = 'floating'
): Promise<void> {
  setShellViewport(viewport)
  await act(async () => {
    renderWithTheme(<Screen thread={thread} />)
    await Promise.resolve()
    await Promise.resolve()
  })
  await screen.findByRole('button', { name: 'chat.moreActions' }, SOON)
}

const details = (): HTMLElement | null =>
  screen.queryByRole('complementary', { name: 'Details' })
const button = (name: string): HTMLElement | null =>
  screen.queryByRole('button', { name })

function expectOpenWindow(): void {
  expect(button('chat.minimizeThread')).not.toBeNull()
  expect(button('chat.restoreThread')).toBeNull()
  expect(screen.getByRole('textbox', { name: 'Reply in thread' })).toBeTruthy()
}

function expectFoldedWindow(): void {
  expect(button('chat.restoreThread')).not.toBeNull()
  expect(button('chat.minimizeThread')).toBeNull()
  expect(button('chat.shrinkThread')).toBeNull()
}

function expectExpanded(): void {
  expect(button('chat.shrinkThread')).not.toBeNull()
  expect(screen.queryByRole('textbox', { name: 'Write a message' })).toBeNull()
}

function focus(element: HTMLElement | null): void {
  act(() => {
    element?.focus()
  })
  expect(element).not.toBeNull()
  expect(document.activeElement).toBe(element)
}

function pressEscape(): void {
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
}

const replyField = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'Reply in thread' })

describe('Escape in a thread window, the side pane floating beside it (#1351, D220)', () => {
  it.each([
    ['the reply field', replyField],
    ['a button of its header', () => button('chat.expandThread')]
  ])(
    'closes the pane first, from %s, and leaves the window open',
    async (_from, where) => {
      await renderScreen('open')
      focus(where())

      pressEscape()

      expect(details()).toBeNull()
      expectOpenWindow()
    }
  )

  it('folds the window on the next Escape', async () => {
    await renderScreen('open')
    focus(replyField())

    pressEscape()
    pressEscape()

    expect(details()).toBeNull()
    expectFoldedWindow()
  })
})

describe('Escape in a menu or a modal dialog opened from a thread, the side pane floating (#1351, D220)', () => {
  const places = [
    ['a thread window', 'open', expectOpenWindow],
    ['an expanded thread', 'expanded', expectExpanded]
  ] as const

  it.each(places)(
    'closes the menu of %s alone: the pane and the thread stay as they were',
    async (_name, where, expectUnchanged) => {
      await renderScreen(where)
      fireEvent.click(screen.getByRole('button', { name: 'chat.moreActions' }))
      focus(screen.getAllByRole('menuitem')[0] ?? null)

      pressEscape()

      await waitFor(() => {
        expect(screen.queryByRole('menu')).toBeNull()
      }, SOON)
      expect(details()).not.toBeNull()
      expectUnchanged()
    }
  )

  it.each(places)(
    'closes the dialog opened from %s alone: the pane and the thread stay as they were',
    async (_name, where, expectUnchanged) => {
      await renderScreen(where)
      fireEvent.click(screen.getByRole('button', { name: 'Report' }))
      focus(screen.getByRole('button', { name: 'Send the report' }))

      pressEscape()

      await waitFor(() => {
        expect(
          screen.queryByRole('dialog', { name: 'Report this message?' })
        ).toBeNull()
      }, SOON)
      expect(details()).not.toBeNull()
      expectUnchanged()
    }
  )
})

describe('Escape in an expanded thread, the side pane floating over it (#1351, D220)', () => {
  it.each([
    ['the reply field', replyField],
    ['a button of its header', () => button('chat.shrinkThread')]
  ])(
    'closes the pane first, from %s, and leaves the thread expanded',
    async (_from, where) => {
      await renderScreen('expanded')
      focus(where())

      pressEscape()

      expect(details()).toBeNull()
      expectExpanded()
    }
  )

  it('leaves the thread on the next Escape: the conversation is back, the thread folded in its window', async () => {
    await renderScreen('expanded')
    focus(replyField())

    pressEscape()
    pressEscape()

    expect(details()).toBeNull()
    expect(
      screen.getByRole('textbox', { name: 'Write a message' })
    ).toBeTruthy()
    expectFoldedWindow()
  })

  it('closes the pane alone when the keyboard is in the pane', async () => {
    await renderScreen('expanded')
    focus(screen.getByRole('textbox', { name: 'Search the details' }))

    pressEscape()

    expect(details()).toBeNull()
    expectExpanded()
  })
})

describe('Escape in a thread, the side pane docked beside the conversation', () => {
  it('folds the window at once and keeps the pane', async () => {
    await renderScreen('open', 'docked')
    focus(replyField())

    pressEscape()

    expectFoldedWindow()
    expect(details()).not.toBeNull()
  })

  it('leaves the expanded thread at once and keeps the pane', async () => {
    await renderScreen('expanded', 'docked')
    focus(replyField())

    pressEscape()

    expectFoldedWindow()
    expect(details()).not.toBeNull()
  })
})

describe('Escape in the window of a call, the side pane floating (D571)', () => {
  it('folds no thread window and closes neither the pane nor the call window', async () => {
    await renderScreen('open')
    focus(button('Mute the microphone'))

    pressEscape()

    expectOpenWindow()
    expect(details()).not.toBeNull()
    expect(screen.getByRole('dialog', { name: 'Call in General' })).toBeTruthy()
  })

  it('leaves an expanded thread where it is, and the pane', async () => {
    await renderScreen('expanded')
    focus(button('Mute the microphone'))

    pressEscape()

    expectExpanded()
    expect(details()).not.toBeNull()
  })
})
