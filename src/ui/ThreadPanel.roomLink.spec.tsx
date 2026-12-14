/** @jest-environment jsdom */
// Feedback 2026-12-09: « I can reply in the thread, but I don't know where
// this thread comes from. » The line under the title says « Thread in <room> »
// and is a button that goes to the room, on the root message.
import { act, fireEvent, screen } from '@testing-library/react'
import { useEffect, useState } from 'react'

import { aMessage, aRoom } from '@/test/builders'
import type * as Mocks from '@/test/chatPaneMocks'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ThreadPanel } from './ThreadPanel'

jest.mock(
  'react-router',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').routerMock
)
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: object) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
    lang: 'en'
  })
}))
let mockRooms: unknown[] = []
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: {
      openAssistantPanel: null,
      tracking: { trackUiAction: jest.fn() },
      rooms: { fetchRoomList: () => Promise.resolve(mockRooms) },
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
  useQuery: ({
    queryFn,
    select
  }: {
    queryFn?: () => unknown
    select?: (data: unknown) => unknown
  }) => {
    const [data, setData] = useState<unknown>(undefined)
    useEffect(() => {
      void Promise.resolve()
        .then(() => queryFn?.())
        .then(value => (select ? select(value) : value))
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

const onOpenRoom = jest.fn()

async function renderPanel(isFolded = false): Promise<void> {
  await act(async () => {
    renderWithTheme(
      <ThreadPanel
        roomId="!r:x"
        threadId="$t"
        isFolded={isFolded}
        onToggleExpanded={jest.fn()}
        onToggleFolded={jest.fn()}
        onClose={jest.fn()}
        onOpenProfile={jest.fn()}
        onOpenRoom={onOpenRoom}
      />
    )
    await Promise.resolve()
    await Promise.resolve()
  })
}

beforeEach(() => {
  onOpenRoom.mockClear()
  mockRooms = [
    { room: aRoom({ id: '!r:x', name: 'Design team', hasName: true }) }
  ]
})

describe('the window of a thread says which room it comes from', () => {
  it('reads « Thread in <room> » under the title', async () => {
    await renderPanel()

    expect(screen.getByTestId('pane-subtitle').textContent).toContain(
      'chat.threadInRoom {"room":"Design team"}'
    )
  })

  it('offers a button named after the room, which goes to the room', async () => {
    await renderPanel()

    fireEvent.click(screen.getByTestId('thread-room-link'))

    expect(screen.getByTestId('thread-room-link').tagName).toBe('BUTTON')
    expect(screen.getByTestId('thread-room-link').textContent).toContain(
      'Design team'
    )
    expect(onOpenRoom).toHaveBeenCalledTimes(1)
  })

  it('stays « Thread », with no button, while the room is unknown', async () => {
    mockRooms = []
    await renderPanel()

    expect(screen.getByTestId('pane-subtitle').textContent).toBe('chat.thread')
    expect(screen.queryByTestId('thread-room-link')).toBeNull()
  })

  it('shows no button on a folded window', async () => {
    await renderPanel(true)

    expect(screen.queryByTestId('thread-room-link')).toBeNull()
  })

  it('has « Go to original message » in its « … » menu, which goes to the room', async () => {
    await renderPanel()

    fireEvent.click(screen.getByTestId('thread-menu'))
    fireEvent.click(screen.getByTestId('thread-go-to-message'))

    expect(onOpenRoom).toHaveBeenCalledTimes(1)
  })
})
