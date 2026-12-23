/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { type ReactNode } from 'react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import en from '@/locales/en.json'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomList } from './RoomList'
import { saveDisplayPreferences, saveStatusPreset } from './displayPreferences'
import { chatKeys } from './queries'
import { ToastHost } from './toasts'

jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/rooms', search: '', state: null }),
  useMatch: () => null,
  useNavigate: () => () => undefined
}))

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
  notifications: {
    fetchDoNotDisturb: () => Promise<boolean>
    saveDoNotDisturb: jest.Mock
    subscribeDoNotDisturb: (listener: (isOn: boolean) => void) => () => void
  }
  [port: string]: unknown
} = {
  tracking: { trackUiAction: jest.fn() },
  profile: { setPreset: jest.fn(() => Promise.resolve({ ok: true })) },
  notifications: {
    fetchDoNotDisturb: () => Promise.resolve(false),
    saveDoNotDisturb: jest.fn(),
    subscribeDoNotDisturb: () => () => undefined
  },
  contacts: { searchContacts: null },
  messages: {
    searchAllMessages: () =>
      Promise.resolve({ messages: [], isComplete: true, next: null })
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

async function renderList(): Promise<HTMLElement> {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } }
  })
  client.setQueryData(chatKeys.rooms('account'), [ROOM])
  client.setQueryData(chatKeys.sync('account'), 'ready')
  renderWithTheme(
    <QueryClientProvider client={client}>
      <RoomList />
      <ToastHost />
    </QueryClientProvider>
  )
  await screen.findByTestId('create-room')
  return screen.getByRole('button', { name: 'Do not disturb' })
}

const isPressed = (button: HTMLElement): string | null =>
  button.getAttribute('aria-pressed')

const storedDisplay = (): Record<string, unknown> =>
  JSON.parse(localStorage.getItem('twake-chat.display') ?? '{}') as Record<
    string,
    unknown
  >

let rules: InMemoryChatRepository

beforeEach(() => {
  jest.clearAllMocks()
  performance.getEntriesByName = () => []
  performance.mark = () => ({}) as PerformanceMark
  mockApp.profile.setPreset = jest.fn(() => Promise.resolve({ ok: true }))
  rules = new InMemoryChatRepository({})
  mockApp.notifications = {
    fetchDoNotDisturb: () => rules.fetchDoNotDisturb(),
    saveDoNotDisturb: jest.fn((isOn: boolean) => rules.saveDoNotDisturb(isOn)),
    subscribeDoNotDisturb: listener => rules.subscribeDoNotDisturb(listener)
  }
  localStorage.clear()
  saveDisplayPreferences({
    statusPreset: 'available',
    ...({ doNotDisturb: false } as object)
  })
})

describe('the bell of the room list (Do not disturb)', () => {
  it('sits left of the create pen, in the header of the room list', async () => {
    const bell = await renderList()

    expect(bell.getAttribute('data-testid')).toBe('nav-dnd')
    const pen = screen.getByTestId('create-room')
    expect(
      bell.compareDocumentPosition(pen) & Node.DOCUMENT_POSITION_FOLLOWING
    ).not.toBe(0)
  })

  it('is off while the master rule of the account is off', async () => {
    const bell = await renderList()

    expect(isPressed(bell)).toBe('false')
  })

  it('is on when the master rule is on: after a reload, or set on another device', async () => {
    rules.changeDoNotDisturbElsewhere(true)

    const bell = await renderList()

    await waitFor(() => {
      expect(isPressed(bell)).toBe('true')
    })
  })

  it('a press turns the master rule on, and the status « Do not disturb »', async () => {
    const bell = await renderList()

    fireEvent.click(bell)

    await waitFor(() => {
      expect(isPressed(bell)).toBe('true')
    })
    expect(mockApp.notifications.saveDoNotDisturb).toHaveBeenCalledWith(
      true,
      'pointer'
    )
    expect(await rules.fetchDoNotDisturb()).toBe(true)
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

  it('a second press turns the master rule off, back to « Available »', async () => {
    const bell = await renderList()

    fireEvent.click(bell)
    await waitFor(() => {
      expect(isPressed(bell)).toBe('true')
    })
    fireEvent.click(bell)

    await waitFor(() => {
      expect(isPressed(bell)).toBe('false')
    })
    expect(mockApp.notifications.saveDoNotDisturb).toHaveBeenLastCalledWith(
      false,
      'pointer'
    )
    expect(await rules.fetchDoNotDisturb()).toBe(false)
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

  it('follows the master rule changed by another client while on screen', async () => {
    const bell = await renderList()

    act(() => {
      rules.changeDoNotDisturbElsewhere(true)
    })
    await waitFor(() => {
      expect(isPressed(bell)).toBe('true')
    })
    act(() => {
      rules.changeDoNotDisturbElsewhere(false)
    })
    await waitFor(() => {
      expect(isPressed(bell)).toBe('false')
    })
  })

  it('keeps no copy on this device: the storage of the browser never says it', async () => {
    const bell = await renderList()

    fireEvent.click(bell)
    await waitFor(() => {
      expect(isPressed(bell)).toBe('true')
    })

    expect(storedDisplay().doNotDisturb).not.toBe(true)
    expect(storedDisplay().statusPreset).not.toBe('dnd')
  })

  it('ignores a choice an earlier version kept on the device, the master rule off', async () => {
    localStorage.setItem(
      'twake-chat.display',
      JSON.stringify({ doNotDisturb: true, statusPreset: 'dnd' })
    )
    saveStatusPreset('dnd')

    const bell = await renderList()
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0))
    })

    expect(isPressed(bell)).toBe('false')
  })

  it('stays off and says so when the server refuses the rule', async () => {
    rules.failsDoNotDisturb = true
    const bell = await renderList()

    fireEvent.click(bell)

    expect(await screen.findByRole('alert')).not.toBeNull()
    expect(isPressed(bell)).toBe('false')
    expect(await rules.fetchDoNotDisturb()).toBe(false)
  })

  it('a refused press changes neither the status nor the analytics', async () => {
    rules.changeDoNotDisturbElsewhere(true)
    saveStatusPreset('away')
    const bell = await renderList()
    await waitFor(() => {
      expect(isPressed(bell)).toBe('true')
    })
    rules.failsDoNotDisturb = true

    fireEvent.click(bell)

    expect(await screen.findByRole('alert')).not.toBeNull()
    expect(isPressed(bell)).toBe('true')
    expect(mockApp.profile.setPreset).not.toHaveBeenCalled()
    expect(storedDisplay().statusPreset).toBe('away')
    expect(mockApp.tracking.trackUiAction).not.toHaveBeenCalledWith(
      expect.objectContaining({ setting: 'do_not_disturb' })
    )
  })

  it('still turns on where the server has no presence', async () => {
    mockApp.profile.setPreset = null
    const bell = await renderList()

    fireEvent.click(bell)

    await waitFor(() => {
      expect(isPressed(bell)).toBe('true')
    })
    expect(await rules.fetchDoNotDisturb()).toBe(true)
  })
})
