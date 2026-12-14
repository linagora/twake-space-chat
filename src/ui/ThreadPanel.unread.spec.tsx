/** @jest-environment jsdom */
import { act, screen } from '@testing-library/react'
import { useEffect, useState } from 'react'

import type * as Mocks from '@/test/chatPaneMocks'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ThreadPanel } from './ThreadPanel'

jest.mock(
  'react-router',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').routerMock
)
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, options?: { smart_count?: number }) =>
      options?.smart_count === undefined
        ? key
        : `${key}:${String(options.smart_count)}`,
    lang: 'en'
  })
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
        fetchThreadMessages: () => Promise.resolve([])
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

async function renderPanel(
  props: { unreadCount?: number; isFolded?: boolean } = {}
): Promise<void> {
  await act(async () => {
    renderWithTheme(
      <ThreadPanel
        roomId="!r:x"
        threadId="$t"
        onToggleExpanded={jest.fn()}
        onToggleFolded={jest.fn()}
        onClose={jest.fn()}
        onOpenProfile={jest.fn()}
        onOpenRoom={jest.fn()}
        {...props}
      />
    )
    // Let the follow and resolution queries answer
    await Promise.resolve()
  })
}

describe('the window of a thread with unread replies (D575)', () => {
  it('shows the count of unread replies in its title', async () => {
    await renderPanel({ unreadCount: 3 })

    const badge = screen.getByTestId('thread-unread')
    expect(badge.textContent).toBe('3')
  })

  it.each([[0], [undefined]])('shows no count when it is %s', async count => {
    await renderPanel({ unreadCount: count })

    expect(screen.queryByTestId('thread-unread')).toBeNull()
  })

  it('keeps its « … » menu when unfolded', async () => {
    await renderPanel({ isFolded: false })
    expect(screen.getByTestId('thread-menu')).toBeTruthy()
  })

  it('hides its « … » menu when folded', async () => {
    await renderPanel({ isFolded: true })
    expect(screen.queryByTestId('thread-menu')).toBeNull()
  })
})
