/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'
import { type ReactNode } from 'react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import en from '@/locales/en.json'
import { aRoom } from '@/test/builders'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomList } from './RoomList'
import {
  readDisplayPreferences,
  saveDisplayPreferences,
  saveStatusPreset
} from './displayPreferences'
import { chatKeys } from './queries'

/*
 * « Do not disturb » is a moon left of the bell of the room list, no longer
 * a switch of the settings (Clément, 2026-11-09, D646, updates D439): a
 * press turns it on or off, as the switch did. On, no incoming call window
 * on this device and the status preset « Do not disturb »; off, back to
 * « Available » when the preset was that one.
 */

jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/rooms', search: '', state: null }),
  useMatch: () => null,
  useNavigate: () => () => undefined
}))

/** The English of the app, by its key: the names a user reads. */
function mockTranslate(key: string): string {
  let value: unknown = en
  for (const part of key.split('.')) {
    value =
      typeof value === 'object' && value !== null
        ? (value as Record<string, unknown>)[part]
        : undefined
  }
  return typeof value === 'string' ? value : key
}
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: mockTranslate, lang: 'en' })
}))
const mockApp: {
  tracking: { trackUiAction: jest.Mock }
  profile: { setPreset: jest.Mock | null }
  [port: string]: unknown
} = {
  tracking: { trackUiAction: jest.fn() },
  profile: { setPreset: jest.fn(() => Promise.resolve({ ok: true })) },
  contacts: { searchContacts: null },
  messages: { searchAllMessages: () => Promise.resolve([]) },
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
  useChatApp: () => ({ app: mockApp, accountKey: 'account' })
}))
jest.mock('./useMyBot', () => ({ useMyAssistantRoomId: () => null }))
const mockFolders = {
  folders: [] as unknown[],
  remove: () => Promise.resolve()
}
jest.mock('./useFolders', () => ({
  useFolders: () => mockFolders,
  folderLabel: () => '',
  folderEditPath: () => ''
}))
jest.mock('./drafts', () => ({
  draftKey: (roomId: string) => roomId,
  readDraft: () => '',
  useDraftsVersion: () => 0
}))
const mockNoCalls = new Map()
const mockVoiceToggle = { toggle: () => undefined, error: null }
jest.mock('./VoiceRooms', () => ({
  useVoiceCalls: () => mockNoCalls,
  useToggleVoiceRoom: () => mockVoiceToggle,
  VoiceParticipants: () => null
}))
jest.mock('./PersonAvatar', () => ({ PersonAvatar: () => null }))
jest.mock('./RoomRowMenu', () => ({ RoomRowMenu: () => null }))
jest.mock('./InvitesSection', () => ({ InvitesSection: () => null }))
// Its search field needs the i18n of twake-mui: the header draws the
// buttons it is given, those under test
jest.mock('@/ds/SidebarHeader/SidebarHeader', () => ({
  SidebarHeader: ({ actions }: { actions?: ReactNode }) => actions
}))

const ROOM: RoomListEntry = {
  room: aRoom({ id: '!room', name: 'Room' }),
  unread: { unreadCount: 0, mentionCount: 0 },
  lastActivityAt: 1_000_000,
  lastMessage: {
    kind: 'text',
    text: 'Hello',
    senderName: 'Bob',
    isOwn: false,
    sentAt: 1_000_000,
    tick: null
  },
  notificationLevel: 'all'
}

/** The room list, and its moon once drawn. */
async function renderList(): Promise<HTMLElement> {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } }
  })
  client.setQueryData(chatKeys.rooms('account'), [ROOM])
  client.setQueryData(chatKeys.sync('account'), 'ready')
  renderWithTheme(
    <QueryClientProvider client={client}>
      <RoomList />
    </QueryClientProvider>
  )
  await screen.findByTestId('nav-activity')
  return screen.getByRole('button', { name: 'Do not disturb' })
}

const isPressed = (button: HTMLElement): string | null =>
  button.getAttribute('aria-pressed')

beforeEach(() => {
  jest.clearAllMocks()
  // jsdom has no performance timeline: the mark of the first rooms drawn
  performance.getEntriesByName = () => []
  performance.mark = () => ({}) as PerformanceMark
  mockApp.profile.setPreset = jest.fn(() => Promise.resolve({ ok: true }))
  localStorage.clear()
  // The choices of this device are kept by the module: back to the defaults
  saveDisplayPreferences({ doNotDisturb: false, statusPreset: 'available' })
})

describe('the moon of the room list (Do not disturb)', () => {
  it('sits left of the bell, in the header of the room list', async () => {
    const moon = await renderList()

    expect(moon.getAttribute('data-testid')).toBe('nav-dnd')
    const bell = screen.getByTestId('nav-activity')
    // Before the bell in the reading order: at its left
    expect(
      moon.compareDocumentPosition(bell) & Node.DOCUMENT_POSITION_FOLLOWING
    ).not.toBe(0)
  })

  it('is off by default', async () => {
    const moon = await renderList()

    expect(isPressed(moon)).toBe('false')
    expect(readDisplayPreferences().doNotDisturb).toBe(false)
  })

  it('a press turns it on: no call window here, the status « Do not disturb »', async () => {
    const moon = await renderList()

    fireEvent.click(moon)

    expect(isPressed(moon)).toBe('true')
    expect(readDisplayPreferences()).toMatchObject({
      doNotDisturb: true,
      statusPreset: 'dnd'
    })
    expect(mockApp.profile.setPreset).toHaveBeenCalledWith('dnd', 'pointer')
    expect(mockApp.tracking.trackUiAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'display_setting_changed',
        setting: 'do_not_disturb',
        value: 'true',
        input: 'pointer'
      })
    )
  })

  it('a second press turns it off, back to « Available »', async () => {
    const moon = await renderList()

    fireEvent.click(moon)
    fireEvent.click(moon)

    expect(isPressed(moon)).toBe('false')
    expect(readDisplayPreferences()).toMatchObject({
      doNotDisturb: false,
      statusPreset: 'available'
    })
    expect(mockApp.profile.setPreset).toHaveBeenLastCalledWith(
      'available',
      'pointer'
    )
    expect(mockApp.tracking.trackUiAction).toHaveBeenLastCalledWith(
      expect.objectContaining({
        name: 'display_setting_changed',
        setting: 'do_not_disturb',
        value: 'false'
      })
    )
  })

  it('shows on when « Do not disturb » was picked as the status', async () => {
    saveStatusPreset('dnd')

    const moon = await renderList()

    expect(isPressed(moon)).toBe('true')
  })

  it('follows a status picked elsewhere while it is on screen', async () => {
    const moon = await renderList()

    act(() => {
      saveStatusPreset('dnd')
    })
    expect(isPressed(moon)).toBe('true')
    act(() => {
      saveStatusPreset('away')
    })
    expect(isPressed(moon)).toBe('false')
  })

  it('turned off, keeps a status other than « Do not disturb »', async () => {
    // Stored by an earlier version: on, with another status
    saveDisplayPreferences({ doNotDisturb: true, statusPreset: 'away' })
    const moon = await renderList()
    expect(isPressed(moon)).toBe('true')

    fireEvent.click(moon)

    expect(isPressed(moon)).toBe('false')
    expect(readDisplayPreferences()).toMatchObject({
      doNotDisturb: false,
      statusPreset: 'away'
    })
  })

  it('still turns on where the server has no presence', async () => {
    mockApp.profile.setPreset = null
    const moon = await renderList()

    fireEvent.click(moon)

    expect(isPressed(moon)).toBe('true')
    expect(readDisplayPreferences().doNotDisturb).toBe(true)
  })
})
