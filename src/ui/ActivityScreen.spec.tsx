/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, within } from '@testing-library/react'
import { type useSyncExternalStore as UseSyncExternalStore } from 'react'

import { I18n } from 'twake-i18n'

import { type Activity, type ActivityMention } from '@/domain/activity'
import { aMessage, aThread } from '@/test/builders'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ActivityScreen } from './ActivityScreen'
import { chatKeys } from './queries'

// react-router 8 is ES modules only, which Jest cannot run as CommonJS: a
// small router of the search alone, which re-renders its readers when the
// screen writes it, as the real one does
let mockPathname = '/activity'
let mockSearch = ''
const mockAddressListeners = new Set<() => void>()
/** Every write of the search by the screen, `replace` as it asked. */
let mockWrites: { search: string; replace: boolean }[] = []
const mockNavigate = jest.fn()
/** Moves the address to `search`, as a link or the back button would. */
function mockGoTo(search: string): void {
  mockSearch = search
  mockAddressListeners.forEach(listener => {
    listener()
  })
}
jest.mock('react-router', () => {
  const { useSyncExternalStore } = jest.requireActual<{
    useSyncExternalStore: typeof UseSyncExternalStore
  }>('react')
  const useMockSearch = (): string =>
    useSyncExternalStore(
      listener => {
        mockAddressListeners.add(listener)
        return () => mockAddressListeners.delete(listener)
      },
      () => mockSearch
    )
  type Next =
    | ConstructorParameters<typeof URLSearchParams>[0]
    | ((
        prev: URLSearchParams
      ) => ConstructorParameters<typeof URLSearchParams>[0])
  const setSearchParams = (
    next: Next,
    options?: { replace?: boolean }
  ): void => {
    const value =
      typeof next === 'function' ? next(new URLSearchParams(mockSearch)) : next
    const text = new URLSearchParams(value).toString()
    const search = text === '' ? '' : `?${text}`
    mockWrites.push({ search, replace: options?.replace === true })
    mockGoTo(search)
  }
  return {
    useLocation: () => {
      const search = useMockSearch()
      return {
        pathname: mockPathname,
        search,
        hash: '',
        state: null,
        key: search
      }
    },
    useNavigate: () => mockNavigate,
    useSearchParams: () => [
      new URLSearchParams(useMockSearch()),
      setSearchParams
    ]
  }
})
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (
      key: string,
      values?: { smart_count?: number; name?: string; emoji?: string }
    ) =>
      [key, values?.smart_count, values?.name, values?.emoji]
        .filter(v => v !== undefined && v !== '')
        .join(' '),
    lang: 'en'
  })
}))
const mockApp = {
  tracking: { trackUiAction: jest.fn() },
  notifications: { fetchActivity: jest.fn() },
  messages: {
    fetchSavedMessages: jest.fn(),
    setSaved: jest.fn(() => Promise.resolve())
  },
  rooms: { fetchRoomList: jest.fn(), markRoomAsRead: jest.fn() },
  // Null: a deployment without calls (D855)
  calls: { callControls: {} as object | null }
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({ app: mockApp, accountKey: 'account' })
}))
jest.mock('./PersonAvatar', () => ({ PersonAvatar: () => null }))
jest.mock('./displayPreferences', () => ({
  useDisplayPreferences: () => ({ clock: '24h' })
}))

const NOW = new Date(2026, 10, 4, 12).getTime()
const mention = (id: string, overrides = {}): ActivityMention => ({
  roomId: '!r',
  roomName: 'Room',
  message: aMessage({
    id,
    senderName: 'Ann',
    text: `about ${id}`,
    sentAt: NOW,
    ...overrides
  })
})
const room = (
  id: string,
  unreadCount: number,
  mentionCount: number
): unknown => ({
  room: { id, name: `Room ${id}` },
  unread: { unreadCount, mentionCount },
  lastMessage: { sentAt: NOW, senderName: 'Bob', text: 'hello' }
})

function firstOf(elements: HTMLElement[]): HTMLElement {
  const [element] = elements
  if (!element) throw new Error('no element')
  return element
}

function setNarrow(isNarrow: boolean): void {
  window.matchMedia = jest.fn().mockReturnValue({
    matches: isNarrow,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  })
}

let client: QueryClient
function renderScreen({
  activity = { mentions: [], threads: [], reactions: [], missedCalls: [] },
  rooms = [],
  saved = []
}: {
  activity?: Activity
  rooms?: unknown[]
  saved?: unknown[]
} = {}): { unmount: () => void } {
  client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } }
  })
  client.setQueryData(chatKeys.activity('account'), activity)
  client.setQueryData(chatKeys.rooms('account'), rooms)
  client.setQueryData(chatKeys.saved('account'), saved)
  return renderWithTheme(
    <QueryClientProvider client={client}>
      <I18n
        lang="en"
        defaultLang="en"
        dictRequire={() => ({})}
        polyglot={null}
        context={null}
      >
        <ActivityScreen />
      </I18n>
    </QueryClientProvider>
  )
}

beforeEach(() => {
  jest.clearAllMocks()
  setNarrow(false)
  mockApp.messages.setSaved.mockImplementation(() => Promise.resolve())
  mockPathname = '/activity'
  mockSearch = ''
  mockWrites = []
  jest.useFakeTimers({ now: NOW, doNotFake: ['queueMicrotask'] })
})
afterEach(() => {
  jest.useRealTimers()
})

describe('ActivityScreen, its count', () => {
  it('shows what the bell counts, not the length of the list', () => {
    renderScreen({
      activity: {
        missedCalls: [],
        mentions: Array.from({ length: 50 }, (_, i) =>
          mention(`$${String(i)}`)
        ),
        threads: [],
        reactions: []
      },
      rooms: [room('!a', 9, 3), room('!b', 2, 1), room('!c', 7, 0)]
    })

    expect(screen.getByTestId('activity-count').textContent).toBe('4')
  })

  it('shows none once nothing mentions the user', () => {
    renderScreen({ rooms: [room('!a', 9, 0)] })

    expect(screen.queryByTestId('activity-count')).toBe(null)
  })
})

describe('ActivityScreen, the way back', () => {
  it('goes back to the room list, the open room staying in the centre', () => {
    mockPathname = '/rooms/!r/activity'
    renderScreen()

    fireEvent.click(screen.getByTestId('back-to-list'))

    expect(mockNavigate).toHaveBeenCalledWith('/rooms/!r')
  })

  it('goes back to the list on a phone, not to the open room', () => {
    setNarrow(true)
    mockPathname = '/rooms/!r/activity'
    renderScreen()

    fireEvent.click(screen.getByTestId('back-to-list'))

    expect(mockNavigate).toHaveBeenCalledWith('/')
  })

  it('leaves a trailing slash out of the way back', () => {
    mockPathname = '/rooms/!r/activity/'
    renderScreen()

    fireEvent.click(screen.getByTestId('back-to-list'))

    expect(mockNavigate).toHaveBeenCalledWith('/rooms/!r')
  })

  it('goes back to the room list when no room is open', () => {
    renderScreen()

    fireEvent.click(screen.getByTestId('back-to-list'))

    expect(mockNavigate).toHaveBeenCalledWith('/')
  })
})

describe('ActivityScreen, its rows', () => {
  it('opens an unread room and marks it read, one or all', () => {
    renderScreen({ rooms: [room('!a', 2, 0), room('!b', 1, 0)] })

    const first = firstOf(screen.getAllByTestId('inbox-room'))
    fireEvent.click(firstOf(within(first).getAllByRole('button')))
    expect(mockNavigate).toHaveBeenCalledWith('/rooms/!a')
    expect(mockApp.tracking.trackUiAction).toHaveBeenCalledWith({
      name: 'inbox_room_opened',
      roomId: '!a',
      input: 'pointer'
    })

    fireEvent.click(within(first).getByTestId('inbox-mark-read'))
    expect(mockApp.rooms.markRoomAsRead).toHaveBeenCalledWith('!a', 'pointer')

    jest.clearAllMocks()
    fireEvent.click(screen.getByTestId('inbox-mark-all-read'))
    expect(mockApp.rooms.markRoomAsRead).toHaveBeenCalledTimes(2)
  })

  it('has nothing to mark read in an empty inbox', () => {
    renderScreen()

    expect(
      screen.getByTestId('inbox-mark-all-read').hasAttribute('disabled')
    ).toBe(true)
  })

  // An icon alone, its name in a tooltip: the title is no longer cut (D646)
  // Its tooltip is that of every icon button (IconAction): the e2e reads it
  it('« Mark all read » is an icon alone, still named for screen readers', () => {
    renderScreen({ rooms: [room('!a', 2, 0)] })

    const markAll = screen.getByRole('button', { name: 'activity.markAllRead' })
    expect(markAll.textContent.trim()).toBe('')
    expect(markAll.hasAttribute('disabled')).toBe(false)

    fireEvent.click(markAll)
    expect(mockApp.rooms.markRoomAsRead).toHaveBeenCalledWith('!a', 'pointer')
  })

  it('« Mark all read » stays an icon, disabled, when nothing is unread', () => {
    renderScreen()

    const markAll = screen.getByRole('button', { name: 'activity.markAllRead' })
    expect(markAll.textContent.trim()).toBe('')
    expect(markAll.hasAttribute('disabled')).toBe(true)
  })

  it('opens a mention at its message, without counting a room opening', () => {
    renderScreen({
      activity: {
        mentions: [mention('$m')],
        threads: [],
        reactions: [],
        missedCalls: []
      }
    })

    fireEvent.click(
      within(screen.getByTestId('activity-mention')).getByRole('button')
    )

    expect(mockNavigate).toHaveBeenCalledWith('/rooms/!r?event=%24m')
    expect(mockApp.tracking.trackUiAction).not.toHaveBeenCalled()
  })

  it('opens a reaction at its message and tells it', () => {
    renderScreen({
      activity: {
        missedCalls: [],
        mentions: [],
        threads: [],
        reactions: [
          {
            roomId: '!r',
            roomName: 'Room',
            key: '👍',
            senderName: 'Ann',
            reactedAt: NOW,
            message: aMessage({ id: '$m', text: 'mine' })
          }
        ]
      }
    })

    const row = screen.getByTestId('activity-reaction')
    expect(row.textContent).toContain('activity.action.reaction 👍')
    fireEvent.click(within(row).getByRole('button'))
    expect(mockApp.tracking.trackUiAction).toHaveBeenCalledWith({
      name: 'activity_reaction_opened',
      roomId: '!r',
      input: 'pointer'
    })
  })

  /** The room and the query the screen navigated to, whatever their order. */
  function openedAddress(): { path: string; query: Record<string, string> } {
    const [to] = mockNavigate.mock.calls.at(-1) as [string]
    const [path = '', search = ''] = to.split('?')
    return { path, query: Object.fromEntries(new URLSearchParams(search)) }
  }

  it('opens a mention in a thread in that thread, at the message', () => {
    renderScreen({
      activity: {
        mentions: [Object.assign(mention('$reply'), { threadId: '$root' })],
        threads: [],
        reactions: [],
        missedCalls: []
      }
    })

    fireEvent.click(
      within(screen.getByTestId('activity-mention')).getByRole('button')
    )

    expect(openedAddress()).toEqual({
      path: '/rooms/!r',
      query: { thread: '$root', event: '$reply' }
    })
  })

  it('opens a reaction on a thread reply in that thread, at the message', () => {
    renderScreen({
      activity: {
        missedCalls: [],
        mentions: [],
        threads: [],
        reactions: [
          Object.assign(
            {
              roomId: '!r',
              roomName: 'Room',
              key: '👍',
              senderName: 'Ann',
              reactedAt: NOW,
              message: aMessage({ id: '$mine', text: 'mine' })
            },
            { threadId: '$root' }
          )
        ]
      }
    })

    fireEvent.click(
      within(screen.getByTestId('activity-reaction')).getByRole('button')
    )

    expect(openedAddress()).toEqual({
      path: '/rooms/!r',
      query: { thread: '$root', event: '$mine' }
    })
  })

  it('opens a reaction on a main message at that message alone', () => {
    renderScreen({
      activity: {
        missedCalls: [],
        mentions: [],
        threads: [],
        reactions: [
          {
            roomId: '!r',
            roomName: 'Room',
            key: '👍',
            senderName: 'Ann',
            reactedAt: NOW,
            message: aMessage({ id: '$mine', text: 'mine' })
          }
        ]
      }
    })

    fireEvent.click(
      within(screen.getByTestId('activity-reaction')).getByRole('button')
    )

    expect(openedAddress()).toEqual({
      path: '/rooms/!r',
      query: { event: '$mine' }
    })
  })

  describe('a missed call', () => {
    const missed = {
      roomId: '!r',
      roomName: 'Room',
      eventId: '$ring',
      callerId: '@ann:x',
      callerName: 'Ann',
      callerAvatarUrl: null,
      calledAt: NOW,
      canCallBack: true
    }
    const show = (canCallBack: boolean): void => {
      renderScreen({
        activity: {
          mentions: [],
          threads: [],
          reactions: [],
          missedCalls: [{ ...missed, canCallBack }]
        }
      })
    }

    it('tells who called and opens the room at the call', () => {
      show(true)
      const row = screen.getByTestId('activity-missed_call')
      expect(row.textContent).toContain('Ann')
      expect(row.textContent).toContain('activity.action.missed_call')
      fireEvent.click(within(row).getByText('Ann'))
      expect(mockNavigate).toHaveBeenCalledWith('/rooms/!r?event=%24ring')
      expect(mockApp.tracking.trackUiAction).toHaveBeenCalledWith({
        name: 'activity_missed_call_opened',
        roomId: '!r',
        input: 'pointer'
      })
    })

    it('calls back through the screen before the call', () => {
      show(true)
      fireEvent.click(screen.getByTestId('missed-call-back'))
      expect(mockNavigate).toHaveBeenCalledWith('/rooms/!r?call=start')
      expect(mockApp.tracking.trackUiAction).toHaveBeenCalledWith({
        name: 'activity_missed_call_back',
        roomId: '!r',
        input: 'pointer'
      })
    })

    it('offers no call back without calls (D855)', () => {
      mockApp.calls.callControls = null
      show(true)
      expect(screen.queryByTestId('missed-call-back')).toBeNull()
      mockApp.calls.callControls = {}
    })

    it('offers no call back in a group whose call is over', () => {
      show(false)
      expect(screen.queryByTestId('missed-call-back')).toBeNull()
    })
  })

  it('opens a followed thread, with its title and its resolved mark', () => {
    renderScreen({
      activity: {
        missedCalls: [],
        mentions: [],
        reactions: [],
        threads: [
          {
            roomId: '!r',
            roomName: 'Room',
            thread: aThread({
              threadId: '$t',
              title: '**Plan**',
              isResolved: true,
              lastReply: aMessage({ sentAt: NOW, text: '' })
            })
          }
        ]
      }
    })

    const row = screen.getByTestId('activity-thread')
    expect(row.textContent).toContain('Plan · Room')
    // A message the device cannot read says so
    expect(row.textContent).toContain('chat.undecryptable')
    fireEvent.click(firstOf(within(row).getAllByRole('button')))
    expect(mockNavigate).toHaveBeenCalledWith('/rooms/!r?thread=%24t')
  })

  it('unsaves a saved message and reads the list again', async () => {
    renderScreen({
      saved: [
        {
          roomId: '!r',
          roomName: 'Room',
          eventId: '$s',
          savedAt: NOW,
          message: null
        }
      ]
    })
    const invalidate = jest.spyOn(client, 'invalidateQueries')
    await act(async () => {
      fireEvent.click(screen.getByTestId('activity-filter-saved'))
      await Promise.resolve()
    })
    expect(mockApp.tracking.trackUiAction).toHaveBeenCalledWith({
      name: 'activity_filter_changed',
      filter: 'saved',
      input: 'pointer'
    })

    const row = screen.getByTestId('saved-message')
    expect(row.textContent).toContain('activity.savedNotLoaded')
    await act(async () => {
      fireEvent.click(within(row).getByTestId('saved-unsave'))
      await Promise.resolve()
    })

    expect(mockApp.messages.setSaved).toHaveBeenCalledWith(
      '!r',
      '$s',
      false,
      'pointer'
    )
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: chatKeys.saved('account')
    })
  })
})

describe('ActivityScreen, its days and filters', () => {
  it('groups the rows by day', () => {
    const day = 24 * 3600 * 1000
    renderScreen({
      activity: {
        missedCalls: [],
        mentions: [
          mention('$a'),
          mention('$b', { sentAt: NOW - day }),
          mention('$c', { sentAt: NOW - 3 * day })
        ],
        threads: [],
        reactions: []
      }
    })

    const headings = screen
      .getAllByRole('list')
      .map(list => list.parentElement?.textContent ?? '')
    expect(headings[0]).toContain('activity.today')
    expect(headings[1]).toContain('activity.yesterday')
    expect(headings[2]).toContain('November 1, 2026')
  })

  it('says why the list is empty, for a chip or a search', () => {
    renderScreen()
    expect(screen.getByTestId('activity-empty').textContent).toBe(
      'activity.empty.all'
    )

    fireEvent.change(screen.getByTestId('activity-search'), {
      target: { value: 'zzz' }
    })
    expect(screen.getByTestId('activity-empty').textContent).toBe(
      'activity.noMatch'
    )
    expect(screen.getByRole('status').textContent).toBe('activity.noMatch')
  })

  it('says nothing aloud until a search or a chip changes the list', () => {
    renderScreen({
      activity: {
        mentions: [mention('$a')],
        threads: [],
        reactions: [],
        missedCalls: []
      }
    })

    expect(screen.getByRole('status').textContent).toBe('')
  })

  it('finds rows by a search, and tells how many', () => {
    renderScreen({
      activity: {
        missedCalls: [],
        mentions: [mention('$apple'), mention('$pear')],
        threads: [],
        reactions: []
      }
    })

    fireEvent.change(screen.getByTestId('activity-search'), {
      target: { value: 'apple' }
    })

    expect(screen.getAllByTestId('activity-mention')).toHaveLength(1)
    expect(screen.getByRole('status').textContent).toBe('activity.found 1')
  })
})

// The filter lives in the address (Bob, 2026-11-09): « View » of the toast of
// a save made with the Activity already open must still choose « Saved »,
// and a reload keeps the chip chosen
describe('ActivityScreen, its filter in the address', () => {
  const savedEntry = {
    roomId: '!r',
    roomName: 'Room',
    eventId: '$s',
    savedAt: NOW,
    message: aMessage({ id: '$s', text: 'Keep this one', sentAt: NOW })
  }
  const chip = (filter: string, pressed: boolean): HTMLElement =>
    screen.getByRole('button', { name: `activity.filter.${filter}`, pressed })

  /**
   * The last address the screen wrote, whichever way (navigate or
   * setSearchParams), and whether it replaced the entry of the history.
   */
  function lastAddressWrite(): { search: string; replace: boolean } {
    const viaParams = mockWrites.at(-1)
    if (viaParams) return viaParams
    const viaNavigate = mockNavigate.mock.lastCall as
      | [string | { search?: string }, { replace?: boolean } | undefined]
      | undefined
    if (!viaNavigate) throw new Error('the address was not written')
    const [to, options] = viaNavigate
    const url = new URL(
      typeof to === 'string' ? to : `${mockPathname}${to.search ?? ''}`,
      `http://chat.test${mockPathname}`
    )
    return { search: url.search, replace: options?.replace === true }
  }

  it('chooses « Saved » when the address asks for it while already open', async () => {
    mockPathname = '/rooms/!r/activity'
    renderScreen({ saved: [savedEntry] })
    expect(chip('all', true)).toBeTruthy()

    // « View » of the toast: same route, ?filter=saved
    await act(async () => {
      mockGoTo('?filter=saved')
      await Promise.resolve()
    })

    expect(chip('saved', true)).toBeTruthy()
    expect(screen.getByTestId('saved-message').textContent).toContain(
      'Keep this one'
    )
  })

  it('a chip writes ?filter= in place of the current entry of the history', () => {
    renderScreen()

    fireEvent.click(chip('mentions', false))

    const write = lastAddressWrite()
    expect(new URLSearchParams(write.search).get('filter')).toBe('mentions')
    expect(write.replace).toBe(true)
  })

  it('« All » takes ?filter= out of the address', () => {
    mockSearch = '?filter=saved'
    renderScreen()

    fireEvent.click(chip('all', false))

    const write = lastAddressWrite()
    expect(new URLSearchParams(write.search).has('filter')).toBe(false)
    expect(write.replace).toBe(true)
  })

  it('a reload keeps the chip chosen', () => {
    const { unmount } = renderScreen()
    fireEvent.click(chip('replies', false))
    const { search } = lastAddressWrite()

    // The page loads again at the address written
    unmount()
    mockSearch = search
    renderScreen()

    expect(chip('replies', true)).toBeTruthy()
  })
})
