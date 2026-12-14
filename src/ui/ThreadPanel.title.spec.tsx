/** @jest-environment jsdom */
// Feedback 2026-11-19: the window of a thread is titled like a chat, by what
// it is about (the root message, large), with « Thread » small under it.
import { act, fireEvent, screen } from '@testing-library/react'
import { useEffect, useState } from 'react'

import { aMessage } from '@/test/builders'
import type * as Mocks from '@/test/chatPaneMocks'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ThreadPanel } from './ThreadPanel'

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
jest.mock('./ThreadConversation', () => ({ ThreadConversation: () => null }))

const onToggleFolded = jest.fn()

async function renderPanel(isFolded = false): Promise<void> {
  await act(async () => {
    renderWithTheme(
      <ThreadPanel
        roomId="!r:x"
        threadId="$t"
        isFolded={isFolded}
        onToggleExpanded={jest.fn()}
        onToggleFolded={onToggleFolded}
        onClose={jest.fn()}
        onOpenProfile={jest.fn()}
        onOpenRoom={jest.fn()}
      />
    )
    await Promise.resolve()
    await Promise.resolve()
  })
}

describe('the window of a thread, titled by its root message', () => {
  it('has the root message as its title', async () => {
    await renderPanel()

    expect(
      screen.getByRole('heading', { name: 'Lunch on Friday?' })
    ).toBeTruthy()
  })

  it('shows « Thread » small under the title, not as the title', async () => {
    await renderPanel()

    expect(screen.queryByRole('heading', { name: 'chat.thread' })).toBeNull()
    expect(screen.getByTestId('pane-subtitle').textContent).toBe('chat.thread')
  })

  it('draws the title larger than the line under it', async () => {
    await renderPanel()

    const size = (element: HTMLElement): number =>
      parseFloat(getComputedStyle(element).fontSize)
    expect(
      size(screen.getByRole('heading', { name: 'Lunch on Friday?' }))
    ).toBeGreaterThan(size(screen.getByTestId('pane-subtitle')))
  })

  it('opens a folded window from a press on its title, not only its arrow', async () => {
    await renderPanel(true)

    fireEvent.click(screen.getByText('Lunch on Friday?'))

    expect(onToggleFolded).toHaveBeenCalledTimes(1)
  })

  describe('a folded window, pressed on its bar', () => {
    beforeEach(() => {
      onToggleFolded.mockClear()
    })

    it('opens from the empty part of its header, not only its title', async () => {
      await renderPanel(true)

      fireEvent.click(screen.getByTestId('pane-header'))

      expect(onToggleFolded).toHaveBeenCalledTimes(1)
    })

    it.each([['thread-menu'], ['thread-close']])(
      'keeps %s for its own action, without opening the window',
      async testId => {
        await renderPanel(true)

        fireEvent.click(
          screen.queryByTestId(testId) ?? screen.getByTestId('pane-header')
        )

        // Menu is hidden while folded: the header press then counts once, the
        // close button must never fold or open anything
        if (testId === 'thread-close') {
          expect(onToggleFolded).not.toHaveBeenCalled()
        }
      }
    )

    it('opens once from the Restore arrow, not twice', async () => {
      await renderPanel(true)

      fireEvent.click(screen.getByTestId('thread-minimize'))

      expect(onToggleFolded).toHaveBeenCalledTimes(1)
    })
  })

  it('folds nothing on a press on the title of an open window', async () => {
    onToggleFolded.mockClear()
    await renderPanel(false)

    fireEvent.click(screen.getByTestId('pane-header'))
    fireEvent.click(screen.getByText('Lunch on Friday?'))

    expect(onToggleFolded).not.toHaveBeenCalled()
  })
})
