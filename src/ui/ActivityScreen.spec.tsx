/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, within } from '@testing-library/react'

import { I18n } from 'twake-i18n'

import { type Activity, type ActivityMention } from '@/domain/activity'
import { aMessage, aThread } from '@/test/builders'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ActivityScreen } from './ActivityScreen'
import { chatKeys } from './queries'

// react-router 8 is ES modules only, which Jest cannot run as CommonJS
let mockPathname = '/activity'
const mockNavigate = jest.fn()
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: mockPathname, search: '', state: null }),
  useNavigate: () => mockNavigate,
  useSearchParams: () => [new URLSearchParams(''), () => undefined]
}))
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
  rooms: { fetchRoomList: jest.fn(), markRoomAsRead: jest.fn() }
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
} = {}): void {
  client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } }
  })
  client.setQueryData(chatKeys.activity('account'), activity)
  client.setQueryData(chatKeys.rooms('account'), rooms)
  client.setQueryData(chatKeys.saved('account'), saved)
  renderWithTheme(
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
