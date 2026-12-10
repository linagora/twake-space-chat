/** @jest-environment jsdom */
// Saved messages live in the Activity view under « Saved » (D59, D318), and
// nobody found them (Bob, 2026-11-09): a save that succeeds says so in a
// toast whose « View » opens the Activity with « Saved » chosen. Removing
// from saved shows no toast; a failure keeps the failure report. Inside
// Twake Space there is no Activity (no room list, no bell): no « View ».
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { type ReactElement } from 'react'

import { I18n } from 'twake-i18n'

import { type SavedMessage } from '@/domain/savedMessages'
import { aMessage } from '@/test/builders'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { ActivityScreen } from './ActivityScreen'
import { chatKeys } from './queries'
import { useMessageActions } from './useMessageActions'
import en from '../locales/en.json'

// react-router 8 is ES modules only, which Jest cannot run as CommonJS: the
// location is a variable, set from what the toast navigates to
interface FakeLocation {
  pathname: string
  search: string
  hash: string
  state: unknown
  key: string
}
let mockLocation: FakeLocation
const mockNavigate = jest.fn()
jest.mock('react-router', () => ({
  useLocation: () => mockLocation,
  useNavigate: () => mockNavigate,
  useSearchParams: () => [
    new URLSearchParams(mockLocation.search),
    () => undefined
  ]
}))

const ROOM = '!r'
const MESSAGE = aMessage({ id: '$m', text: 'Keep this one', senderName: 'Ann' })
let savedList: SavedMessage[] = []
// Plain functions: `resetMocks` of the Jest config empties every jest.fn
const mockApp = {
  scribe: null,
  tracking: { trackUiAction: jest.fn() },
  assistant: { askAssistant: () => Promise.resolve({ ok: true }) },
  notifications: {
    fetchActivity: () =>
      Promise.resolve({
        mentions: [],
        threads: [],
        reactions: [],
        missedCalls: []
      }),
    fetchAutoTranslate: () => Promise.resolve(null)
  },
  messages: {
    fetchPins: () => Promise.resolve({ canChange: false, messages: [] }),
    fetchSavedMessages: () => Promise.resolve(savedList),
    setSaved: jest.fn()
  },
  rooms: {
    fetchRoomList: () => Promise.resolve([]),
    fetchPermissions: () => Promise.resolve({ canRedact: false }),
    markRoomAsRead: () => Promise.resolve({ ok: true })
  },
  // Not null: a deployment with calls (D855)
  calls: { callControls: {} }
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({ app: mockApp, accountKey: 'account' })
}))
jest.mock('./useMyBot', () => ({
  assistantRoomKey: () => ['assistant'],
  useMyBot: () => null,
  useIsMyAssistant: () => ({ isRoom: () => false })
}))
jest.mock('./PersonAvatar', () => ({ PersonAvatar: () => null }))
jest.mock('./displayPreferences', () => ({
  useDisplayPreferences: () => ({ clock: '24h' })
}))

const report = jest.fn()

/** One message of the room, its « Save » / « Remove from saved » entry. */
function Room(): ReactElement {
  const { actionsFor, dialog } = useMessageActions(
    ROOM,
    report,
    jest.fn(() => Promise.resolve(undefined)),
    true,
    ROOM
  )
  const { save } = actionsFor(MESSAGE)
  return (
    <>
      <button type="button" onClick={save.onToggle}>
        {save.isSaved ? en.chat.unsave : en.chat.save}
      </button>
      {dialog}
    </>
  )
}

let client: QueryClient
function renderInI18n(ui: ReactElement): ReturnType<typeof renderWithTheme> {
  return renderWithTheme(
    <QueryClientProvider client={client}>
      <I18n
        lang="en"
        defaultLang="en"
        dictRequire={() => en}
        polyglot={null}
        context={null}
      >
        {ui}
      </I18n>
    </QueryClientProvider>
  )
}

/** The room open at `path`, the message saved or not yet. */
function renderRoom(
  path: string,
  isSaved = false
): ReturnType<typeof renderWithTheme> {
  window.history.pushState({}, '', path)
  mockLocation = { pathname: path, search: '', hash: '', state: null, key: 'k' }
  savedList = isSaved
    ? [
        {
          roomId: ROOM,
          eventId: MESSAGE.id,
          savedAt: 1,
          roomName: 'Room',
          message: MESSAGE
        }
      ]
    : []
  client.setQueryData(chatKeys.saved('account'), savedList)
  // The app mounts its one toast host beside the screens (D636)
  return renderInI18n(withToasts(<Room />))
}

async function clickSave(label: string): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: label }))
    await Promise.resolve()
  })
}

/** Where the last navigation went, as the router would then show it. */
function locationNavigatedTo(): FakeLocation {
  const [to, options] = mockNavigate.mock.lastCall as [
    string | { pathname?: string; search?: string; hash?: string },
    { state?: unknown } | undefined
  ]
  const url =
    typeof to === 'string'
      ? new URL(to, 'http://chat.test')
      : new URL(
          `${to.pathname ?? ''}${to.search ?? ''}${to.hash ?? ''}`,
          'http://chat.test'
        )
  return {
    pathname: url.pathname,
    search: url.search,
    hash: url.hash,
    state: options?.state ?? null,
    key: 'next'
  }
}

beforeEach(() => {
  jest.clearAllMocks()
  client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } }
  })
  mockApp.messages.setSaved.mockImplementation(
    (_room: string, _event: string, isSaved: boolean) => {
      savedList = isSaved
        ? [
            {
              roomId: ROOM,
              eventId: MESSAGE.id,
              savedAt: 2,
              roomName: 'Room',
              message: MESSAGE
            }
          ]
        : []
      return Promise.resolve({ ok: true })
    }
  )
})
afterEach(() => {
  window.history.pushState({}, '', '/')
})

describe('the toast of a saved message (Bob, 2026-11-09)', () => {
  it('says the message is saved, with « View »', async () => {
    renderRoom(`/rooms/${ROOM}`)

    await clickSave('Save')

    const toast = await screen.findByRole('alert')
    expect(toast.textContent).toMatch(/saved/i)
    expect(screen.getByRole('button', { name: 'View' })).toBeTruthy()
  })

  it('« View » opens the Activity beside the room, « Saved » chosen and the message listed', async () => {
    const { unmount } = renderRoom(`/rooms/${ROOM}`)
    await clickSave('Save')
    fireEvent.click(await screen.findByRole('button', { name: 'View' }))

    // The route of the bell with a room open (D285, D654)
    const next = locationNavigatedTo()
    expect(next.pathname).toBe(`/rooms/${ROOM}/activity`)

    // The router shows the Activity at that address
    unmount()
    mockLocation = next
    renderInI18n(<ActivityScreen />)
    expect(
      screen.getByRole('button', { name: 'Saved', pressed: true })
    ).toBeTruthy()
    await waitFor(() => {
      expect(screen.getByTestId('saved-message').textContent).toContain(
        'Keep this one'
      )
    })
  })

  // A thread window stays open across navigation (D3), here over Settings
  it('« View » opens the Activity of the list without a room open', async () => {
    renderRoom('/settings')
    await clickSave('Save')
    fireEvent.click(await screen.findByRole('button', { name: 'View' }))

    expect(locationNavigatedTo().pathname).toBe('/activity')
  })

  it('shows no toast when the message is removed from saved', async () => {
    renderRoom(`/rooms/${ROOM}`, true)

    await clickSave('Remove from saved')

    await waitFor(() => {
      expect(mockApp.messages.setSaved).toHaveBeenCalledWith(
        ROOM,
        MESSAGE.id,
        false,
        'pointer'
      )
    })
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('button', { name: 'View' })).toBeNull()
  })

  it('keeps the failure report when the save fails, without « View »', async () => {
    mockApp.messages.setSaved.mockImplementation(() =>
      Promise.resolve({ ok: false, error: 'network' })
    )
    renderRoom(`/rooms/${ROOM}`)

    await clickSave('Save')

    await waitFor(() => {
      expect(report).toHaveBeenCalledTimes(1)
    })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('button', { name: 'View' })).toBeNull()
  })

  it('inside Twake Space, says it is saved without « View »: there is no Activity there', async () => {
    renderRoom(`/embed/rooms/${ROOM}`)

    await clickSave('Save')

    const toast = await screen.findByRole('alert')
    expect(toast.textContent).toMatch(/saved/i)
    expect(screen.queryByRole('button', { name: 'View' })).toBeNull()
  })
})
