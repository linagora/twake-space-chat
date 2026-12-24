/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { aRoom } from '@/test/builders'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomList } from './RoomList'
import { chatKeys } from './queries'

jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/rooms/!x', search: '', state: null }),
  useMatch: () => null,
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
const mockApp = {
  tracking: { trackUiAction: () => undefined },
  notifications: {
    fetchDoNotDisturb: () => Promise.resolve(false),
    saveDoNotDisturb: () => Promise.resolve({ ok: true }),
    subscribeDoNotDisturb: () => () => undefined
  },
  contacts: { searchContacts: () => Promise.resolve([]) },
  messages: {
    searchAllMessages: jest.fn<
      Promise<{
        messages: unknown[]
        isComplete: boolean
        next: string | null
      }>,
      [string, readonly string[], string?]
    >()
  },
  rooms: {
    fetchRoomList: () => Promise.resolve([]),
    fetchSyncState: () => Promise.resolve('ready'),
    fetchRoomListProgress: () =>
      Promise.resolve({ shown: 1, total: 1, isLoadingMore: false }),
    fetchPublicRooms: () => Promise.resolve([]),
    fetchSpaceChildren: () => Promise.resolve([]),
    loadMoreRooms: () => Promise.resolve(),
    searchAllRooms: () => Promise.resolve()
  }
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({ app: mockApp, accountKey: 'account', userId: '@me:x' })
}))
jest.mock('./useMyBot', () => ({ useMyAssistantRoomId: () => null }))
const mockFolders = [
  { builtin: 'directs', name: 'Directs', include: [], exclude: [] }
]
jest.mock('./useFolders', () => ({
  useFolders: () => ({
    folders: mockFolders,
    remove: () => Promise.resolve()
  }),
  folderLabel: (folder: { name: string }) => folder.name,
  folderEditPath: () => ''
}))
jest.mock('./displayPreferences', () => ({
  useDisplayPreferences: () => ({
    density: 'comfortable',
    clock: '24h',
    roomOrder: 'recent'
  })
}))
jest.mock('./drafts', () => ({
  draftKey: (roomId: string) => roomId,
  readDraft: () => '',
  useDraftsVersion: () => 0
}))
jest.mock('./VoiceRooms', () => ({
  useVoiceCalls: () => new Map(),
  useToggleVoiceRoom: () => ({ toggle: () => undefined, error: null }),
  VoiceParticipants: () => null
}))
jest.mock('./PersonAvatar', () => ({ PersonAvatar: () => null }))
jest.mock('./RoomRowMenu', () => ({ RoomRowMenu: () => null }))
jest.mock('./InvitesSection', () => ({ InvitesSection: () => null }))
jest.mock('@/ds/SidebarHeader/SidebarHeader', () => ({
  SidebarHeader: ({
    search
  }: {
    search: {
      value: string
      onChange: React.ChangeEventHandler<HTMLInputElement>
    }
  }) => (
    <input
      data-testid="room-list-search"
      value={search.value}
      onChange={search.onChange}
    />
  )
}))

const entry = (id: string, kind: 'discussion' | 'direct'): RoomListEntry => ({
  room: aRoom({ id, name: id.slice(1), kind }),
  unread: { unreadCount: 0, mentionCount: 0 },
  lastActivityAt: 1,
  lastMessage: null,
  notificationLevel: 'all'
})

const hit = (index: number): unknown => ({
  roomId: '!garden',
  messageId: `$m${String(index)}`,
  senderId: '@zed:x',
  senderName: 'Zed',
  text: `tulips ${String(index)}`,
  sentAt: 1000 - index,
  hasFile: false
})
const hits = (from: number, to: number): unknown[] =>
  Array.from({ length: to - from + 1 }, (_, index) => hit(from + index))

const page = (
  messages: unknown[],
  next: string | null = null,
  isComplete = true
): { messages: unknown[]; isComplete: boolean; next: string | null } => ({
  messages,
  isComplete,
  next
})

const calls = (): [string, readonly string[], string?][] =>
  mockApp.messages.searchAllMessages.mock.calls

function answer(pages: (after?: string) => ReturnType<typeof page>): void {
  mockApp.messages.searchAllMessages.mockImplementation(
    (_query, _roomIds, after) => Promise.resolve(pages(after))
  )
}

function renderList(): QueryClient {
  performance.getEntriesByName = () => []
  performance.mark = () => ({}) as PerformanceMark
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } }
  })
  client.setQueryData(chatKeys.rooms('account'), [
    entry('!garden', 'discussion'),
    entry('!zed', 'direct')
  ])
  client.setQueryData(chatKeys.sync('account'), 'ready')
  renderWithTheme(
    <QueryClientProvider client={client}>
      <RoomList />
    </QueryClientProvider>
  )
  return client
}

const type = (text: string): void => {
  fireEvent.change(screen.getByTestId('room-list-search'), {
    target: { value: text }
  })
}

const asked = (): Promise<void> =>
  waitFor(
    () => {
      expect(mockApp.messages.searchAllMessages).toHaveBeenCalled()
    },
    { timeout: 2000 }
  )

const rows = (): number => screen.queryAllByTestId('message-row').length
const rowsBecome = (count: number): Promise<void> =>
  waitFor(
    () => {
      expect(rows()).toBe(count)
    },
    { timeout: 2000 }
  )
const more = (): HTMLElement => screen.getByTestId('messages-more')

describe('RoomList, every message found', () => {
  beforeEach(() => {
    sessionStorage.clear()
    mockApp.messages.searchAllMessages.mockReset()
  })

  it('shows 20 messages, then the following ones on « Show more »', async () => {
    answer(() => page(hits(1, 30)))
    renderList()
    type('tulips')
    await rowsBecome(20)
    expect(more().closest('button')).not.toBeNull()

    fireEvent.click(more())

    await rowsBecome(30)
    expect(screen.queryByTestId('messages-more')).toBeNull()
  })

  it('asks the next page of the server once the held ones are all shown', async () => {
    answer(after =>
      after === 'page2' ? page(hits(25, 40)) : page(hits(1, 25), 'page2')
    )
    renderList()
    type('tulips')
    await rowsBecome(20)

    fireEvent.click(more())
    await rowsBecome(25)
    expect(calls().some(call => call[2])).toBe(false)

    fireEvent.click(more())

    await rowsBecome(40)
    expect(calls().at(-1)?.[2]).toBe('page2')
    expect(screen.queryByTestId('messages-more')).toBeNull()
  })

  it('starts again at 20 for another search', async () => {
    answer(() => page(hits(1, 30)))
    renderList()
    type('tulips')
    await rowsBecome(20)
    fireEvent.click(more())
    await rowsBecome(30)

    type('tulip')

    await rowsBecome(20)
  })

  it('keeps what is shown, and « Show more », when the next page fails', async () => {
    mockApp.messages.searchAllMessages.mockImplementation(
      (_query, _roomIds, after) =>
        after
          ? Promise.reject(new Error('offline'))
          : Promise.resolve(page(hits(1, 5), 'page2'))
    )
    renderList()
    type('tulips')
    await rowsBecome(5)

    fireEvent.click(more())
    await act(() => Promise.resolve())

    expect(rows()).toBe(5)
    expect(more()).toBeTruthy()
  })

  it('asks only for the rooms of the view', async () => {
    answer(() => page([]))
    renderList()
    fireEvent.click(screen.getByText('Directs'))

    type('tulips')
    await asked()

    expect(calls().at(-1)?.[1]).toEqual(['!zed'])
  })

  it('asks again, for the rooms of the view, when the view changes during a search', async () => {
    answer(() => page([]))
    renderList()
    type('tulips')
    await asked()
    expect([...(calls().at(-1)?.[1] ?? [])].sort()).toEqual(['!garden', '!zed'])

    fireEvent.click(screen.getByText('Directs'))

    await waitFor(() => {
      expect(calls().at(-1)?.[1]).toEqual(['!zed'])
    })
  })

  it.each([
    ['some messages', hits(1, 2)],
    ['no result', []]
  ])(
    'says the search covered part of the history, with %s',
    async (_, list) => {
      answer(() => page(list, null, false))
      renderList()
      type('tulips')

      expect(
        await screen.findByTestId('messages-incomplete', undefined, {
          timeout: 2000
        })
      ).toBeTruthy()
    }
  )

  it('says nothing of the sort when it covered everything', async () => {
    answer(() => page(hits(1, 2)))
    renderList()
    type('tulips')
    await rowsBecome(2)

    expect(screen.queryByTestId('messages-incomplete')).toBeNull()
  })

  const unanswered = (): void => {
    mockApp.messages.searchAllMessages.mockImplementation(
      () => new Promise(() => undefined)
    )
  }

  it('keeps the found messages on screen while the search of a new set of rooms has not answered', async () => {
    answer(() => page(hits(1, 2)))
    const client = renderList()
    type('tulips')
    await rowsBecome(2)
    unanswered()

    act(() => {
      client.setQueryData(chatKeys.rooms('account'), [
        entry('!garden', 'discussion'),
        entry('!zed', 'direct'),
        entry('!new', 'discussion')
      ])
    })
    await waitFor(() => {
      expect(calls().at(-1)?.[1]).toContain('!new')
    })

    expect(rows()).toBe(2)
  })

  it('shows no message of the former words while the new ones are searched', async () => {
    answer(() => page(hits(1, 2)))
    renderList()
    type('tulips')
    await rowsBecome(2)
    unanswered()

    type('roses')
    await waitFor(
      () => {
        expect(calls().at(-1)?.[0]).toBe('roses')
      },
      { timeout: 2000 }
    )

    expect(rows()).toBe(0)
  })

  it.each([
    ['held messages', hits(1, 30), null, 20],
    ['a page of the server', hits(1, 5), 'page2', 5]
  ])(
    'moves the keyboard focus to the first row added when the last « Show more », for %s, goes away',
    async (_, first, next, firstAdded) => {
      answer(after => (after ? page(hits(6, 8)) : page(first, next)))
      renderList()
      type('tulips')
      await rowsBecome(firstAdded)
      const button = more()
      button.focus()
      expect(document.activeElement).toBe(button)

      fireEvent.click(button)

      await waitFor(() => {
        expect(screen.queryByTestId('messages-more')).toBeNull()
        expect(document.activeElement).toBe(
          screen.getAllByTestId('message-row')[firstAdded]
        )
      })
    }
  )
})

describe('RoomList, while the messages are searched', () => {
  beforeEach(() => {
    sessionStorage.clear()
    mockApp.messages.searchAllMessages.mockReset()
  })

  const unanswered = (): void => {
    mockApp.messages.searchAllMessages.mockImplementation(
      () => new Promise(() => undefined)
    )
  }
  const progress = (): HTMLElement | null =>
    screen.queryByTestId('messages-searching')
  const expectSearching = (): void => {
    const holder = screen.getByTestId('messages-searching')
    const bars = screen.getAllByRole('progressbar', { name: /\S/ })
    expect(bars.some(bar => holder.contains(bar) || bar.contains(holder))).toBe(
      true
    )
    expect(screen.queryByText('rooms.emptySearch')).toBeNull()
    expect(screen.queryByText('rooms.found')).toBeNull()
  }
  const settled = (): Promise<void> =>
    act(() => new Promise<void>(resolve => setTimeout(resolve, 400)))

  it.each(['zz', 'zzzz'])(
    'shows a named progress, not « no result », as soon as « %s » is typed',
    words => {
      unanswered()
      renderList()

      type(words)

      expectSearching()
    }
  )

  it('keeps the progress, and says no « no result », until the search answers', async () => {
    unanswered()
    renderList()
    type('zzzz')
    await asked()
    await settled()

    expectSearching()
  })

  it('says « no result », without progress, once the search answers with nothing', async () => {
    answer(() => page([]))
    renderList()
    type('zzzz')
    expectSearching()

    expect(
      (
        await screen.findAllByText('rooms.emptySearch', undefined, {
          timeout: 2000
        })
      ).length
    ).toBe(2)
    expect(progress()).toBeNull()
  })

  it('drops the progress once the search finds messages', async () => {
    answer(() => page(hits(1, 2)))
    renderList()
    type('zzzz')
    expectSearching()

    await rowsBecome(2)

    expect(progress()).toBeNull()
  })

  it('drops the progress when the search fails', async () => {
    mockApp.messages.searchAllMessages.mockImplementation(() =>
      Promise.reject(new Error('offline'))
    )
    renderList()
    type('zzzz')
    expectSearching()
    await asked()

    await waitFor(() => {
      expect(progress()).toBeNull()
    })
  })

  it('searches again, without the former « no result », when the words change', async () => {
    answer(() => page([]))
    renderList()
    type('zzzz')
    await screen.findAllByText('rooms.emptySearch', undefined, {
      timeout: 2000
    })
    unanswered()

    type('zzzzq')

    expectSearching()
  })

  it('shows no progress beside a chat already found', async () => {
    unanswered()
    renderList()

    type('garden')
    await asked()

    expect(progress()).toBeNull()
  })

  it('says « no result » for one letter, which searches no message', async () => {
    unanswered()
    renderList()

    type('q')

    expect(screen.getAllByText('rooms.emptySearch').length).toBe(2)
    await settled()
    expect(progress()).toBeNull()
    expect(mockApp.messages.searchAllMessages).not.toHaveBeenCalled()
  })
})

describe('RoomList, the messages shown while the rooms asked change', () => {
  beforeEach(() => {
    sessionStorage.clear()
    mockApp.messages.searchAllMessages.mockReset()
  })

  const addRoom = (client: QueryClient): void => {
    act(() => {
      client.setQueryData(chatKeys.rooms('account'), [
        entry('!garden', 'discussion'),
        entry('!zed', 'direct'),
        entry('!new', 'discussion')
      ])
    })
  }
  const fresh = (messages: unknown[]): unknown[] =>
    (messages as { text: string }[]).map(message => ({
      ...message,
      text: `fresh ${message.text}`
    }))
  const freshShown = (): Promise<void> =>
    waitFor(() => {
      expect(screen.getAllByTestId('message-row')[0]?.textContent).toContain(
        'fresh'
      )
    })

  it('keeps more than 20 rows unfolded', async () => {
    answer(() => page(hits(1, 30)))
    const client = renderList()
    type('tulips')
    await rowsBecome(20)
    fireEvent.click(more())
    await rowsBecome(30)
    answer(() => page(fresh(hits(1, 30))))

    addRoom(client)
    await freshShown()

    expect(rows()).toBe(30)
  })

  it('keeps the pages of the server already loaded', async () => {
    answer(after => (after ? page(hits(26, 40)) : page(hits(1, 25), 'page2')))
    const client = renderList()
    type('tulips')
    await rowsBecome(20)
    fireEvent.click(more())
    await rowsBecome(25)
    fireEvent.click(more())
    await rowsBecome(40)
    answer(after =>
      after ? page(hits(26, 40)) : page(fresh(hits(1, 25)), 'page2')
    )

    addRoom(client)
    await freshShown()

    expect(rows()).toBe(40)
  })

  it('hides at once the messages of rooms outside the view switched to', async () => {
    const ofZed = { ...(hit(3) as object), roomId: '!zed' }
    answer(() => page([hit(1), hit(2), ofZed]))
    renderList()
    type('tulips')
    await rowsBecome(3)
    mockApp.messages.searchAllMessages.mockImplementation(
      () => new Promise(() => undefined)
    )

    fireEvent.click(screen.getByText('Directs'))

    expect(
      screen.queryAllByTestId('message-row').map(row => row.textContent)
    ).toEqual([expect.stringContaining('tulips 3')])
  })
})

describe('RoomList, « Show more » on pages that add nothing new', () => {
  beforeEach(() => {
    sessionStorage.clear()
    mockApp.messages.searchAllMessages.mockReset()
  })

  const nextAfter = (after: string): string =>
    `p${String(Number(after[1]) + 1)}`

  it('goes on to the page that has a new message', async () => {
    answer(after => {
      if (!after) return page(hits(1, 5), 'p1')
      return after === 'p3'
        ? page(hits(6, 8))
        : page(hits(1, 5), nextAfter(after))
    })
    renderList()
    type('tulips')
    await rowsBecome(5)

    fireEvent.click(more())

    await rowsBecome(8)
  })

  it('asks 5 pages at most for one press', async () => {
    answer(after => page(hits(1, 5), after ? nextAfter(after) : 'p1'))
    renderList()
    type('tulips')
    await rowsBecome(5)

    fireEvent.click(more())
    await act(() => new Promise<void>(resolve => setTimeout(resolve, 50)))

    expect(calls().filter(call => call[2])).toHaveLength(5)
    expect(more()).toBeTruthy()
  })
})
