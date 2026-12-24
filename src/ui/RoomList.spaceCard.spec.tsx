/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import type * as ReactModule from 'react'

import { I18nProvider } from '@/app/i18n'
import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { NO_PERMISSIONS } from '@/domain/roomManagement'
import { aRoom } from '@/test/builders'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomList } from './RoomList'
import { chatKeys } from './queries'

const mockRoute = {
  path: '/rooms/!room0',
  listeners: new Set<() => void>(),
  subscribe: (listener: () => void): (() => void) => {
    mockRoute.listeners.add(listener)
    return () => mockRoute.listeners.delete(listener)
  }
}
jest.mock('react-router', () => {
  const react = jest.requireActual<typeof ReactModule>('react')
  const usePath = (): string =>
    react.useSyncExternalStore(mockRoute.subscribe, () => mockRoute.path)
  return {
    useLocation: () => ({ pathname: usePath(), search: '', state: null }),
    useMatch: () => {
      const found = /^\/rooms\/([^/]+)$/.exec(usePath())
      return found ? { params: { roomId: found[1] } } : null
    },
    useNavigate: () => mockNavigate
  }
})
const mockNavigate = jest.fn()

const mockPermissions = { canAddChildren: true }
const mockApp = {
  tracking: { trackUiAction: () => undefined },
  notifications: {
    fetchDoNotDisturb: () => Promise.resolve(false),
    saveDoNotDisturb: () => Promise.resolve({ ok: true }),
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
      Promise.resolve({ shown: 20, total: 20, isLoadingMore: false }),
    fetchPublicRooms: () => Promise.resolve([]),
    fetchSpaceChildren: () => Promise.resolve([]),
    fetchPermissions: () =>
      Promise.resolve({
        ...NO_PERMISSIONS,
        canAddChildren: mockPermissions.canAddChildren
      }),
    loadMoreRooms: () => Promise.resolve(),
    searchAllRooms: () => Promise.resolve()
  }
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({ app: mockApp, accountKey: 'account' })
}))
jest.mock('./useMyBot', () => ({ useMyAssistantRoomId: () => null }))
jest.mock('./useFolders', () => ({
  useFolders: () => ({ folders: [], remove: () => Promise.resolve() }),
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
  SidebarHeader: () => null
}))

const MINUTE = 60_000
const now = new Date(2026, 5, 15, 12, 0).getTime()
let nextIndex = 0

const listed = (
  name: string,
  sentAt: number,
  room: Partial<RoomListEntry['room']> = {},
  unreadCount = 0
): RoomListEntry => {
  nextIndex += 1
  return {
    room: aRoom({ id: `!${name}`, name, ...room }),
    unread: { unreadCount, mentionCount: 0 },
    lastActivityAt: sentAt,
    lastMessage: {
      kind: 'text',
      text: `Message ${String(nextIndex)}`,
      senderName: 'Bob',
      isOwn: false,
      sentAt,
      tick: null
    },
    notificationLevel: 'all'
  }
}
const aSpace = (name: string, sentAt: number): RoomListEntry =>
  listed(name, sentAt, { isSpace: true })
const aChannel = (
  name: string,
  sentAt: number,
  space: string,
  unreadCount = 0
): RoomListEntry =>
  listed(name, sentAt, { parentSpaceIds: [`!${space}`] }, unreadCount)

const projet = (): RoomListEntry[] => [
  aSpace('Projet', now - 60 * MINUTE),
  aChannel('Annonces', now - 5 * MINUTE, 'Projet', 3),
  aChannel('Dev', now - 4 * MINUTE, 'Projet', 2),
  aChannel('Design', now - 3 * MINUTE, 'Projet'),
  aChannel('Random', now - 2 * MINUTE, 'Projet'),
  listed('Alice', now - MINUTE)
]

async function renderRooms(
  entries: RoomListEntry[],
  lang: 'en' | 'fr' = 'en'
): Promise<void> {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } }
  })
  const sorted = (JSON.parse(JSON.stringify(entries)) as RoomListEntry[]).sort(
    (a, b) => b.lastActivityAt - a.lastActivityAt
  )
  client.setQueryData(chatKeys.rooms('account'), sorted)
  client.setQueryData(chatKeys.sync('account'), 'ready')
  renderWithTheme(
    <I18nProvider lang={lang}>
      <QueryClientProvider client={client}>
        <RoomList />
      </QueryClientProvider>
    </I18nProvider>
  )
  await screen.findAllByTestId('room-name')
}

const rowOf = (name: string): HTMLElement => {
  const element = screen
    .getAllByTestId('room-name')
    .find(found => found.textContent === name)
  if (!element) throw new Error(`no row for ${name}`)
  let box: HTMLElement = element
  while (
    box.parentElement?.querySelectorAll('[data-testid="room-name"]').length ===
    1
  )
    box = box.parentElement
  return box
}

const summaryOf = (name: string): HTMLElement =>
  within(rowOf(name)).getByTestId('space-summary')

const addRoomIn = (where: HTMLElement, label: RegExp): HTMLElement | null =>
  within(where).queryByRole('button', { name: label }) ??
  within(where).queryByRole('link', { name: label })

const findAddRoom = (where: HTMLElement): Promise<HTMLElement> =>
  waitFor(() => {
    const found = addRoomIn(where, /Create in space/)
    if (!found) throw new Error('no « Create in space »')
    return found
  })

const fold = async (space: string, hidden: string): Promise<void> => {
  fireEvent.click(
    screen.getByRole('button', { name: `Hide the rooms of ${space}` })
  )
  await waitFor(() => {
    expect(screen.queryByText(hidden)).toBeNull()
  })
}

beforeEach(() => {
  performance.getEntriesByName = () => []
  performance.mark = () => ({}) as PerformanceMark
  mockRoute.path = '/rooms/!room0'
  mockPermissions.canAddChildren = true
  mockNavigate.mockClear()
  jest.spyOn(Date, 'now').mockReturnValue(now)
})
afterEach(() => {
  jest.restoreAllMocks()
  localStorage.clear()
})

describe('the row of a space, a row like the others (no card)', () => {
  const itemOf = (name: string): HTMLElement => {
    const item = rowOf(name).closest('li')
    if (!item) throw new Error(`no list item for ${name}`)
    return item
  }

  const boxesAbove = (name: string): HTMLElement[] => {
    const boxes: HTMLElement[] = []
    let box: HTMLElement | null = itemOf(name)
    while (box && box.dataset.testid !== 'room-list') {
      boxes.push(box)
      box = box.parentElement
    }
    return boxes
  }
  const hasBackground = (box: HTMLElement): boolean => {
    const colour = getComputedStyle(box).backgroundColor
    return (
      colour !== '' && colour !== 'transparent' && colour !== 'rgba(0, 0, 0, 0)'
    )
  }

  const describeBox = (box: HTMLElement): string =>
    `${box.tagName}${box.dataset.testid ? `#${box.dataset.testid}` : ''} ${getComputedStyle(box).backgroundColor}`

  it('the space is an item of the same list as a room outside any space', async () => {
    await renderRooms(projet())

    const sameList =
      itemOf('Projet').parentElement === itemOf('Alice').parentElement
    expect(sameList).toBe(true)
  })

  it('no box with a background of its own holds the space row', async () => {
    await renderRooms(projet())

    expect(boxesAbove('Projet').filter(hasBackground).map(describeBox)).toEqual(
      []
    )
  })

  it('no box with a background of its own holds the rooms of the space', async () => {
    await renderRooms(projet())

    expect(boxesAbove('Dev').filter(hasBackground).map(describeBox)).toEqual([])
  })

  it('a sub-space sits in no box with a background of its own either', async () => {
    await renderRooms([
      aSpace('Projet', now - 60 * MINUTE),
      listed('Equipe', now - 4 * MINUTE, {
        isSpace: true,
        parentSpaceIds: ['!Projet']
      }),
      aChannel('Dev', now - 3 * MINUTE, 'Equipe')
    ])

    expect(boxesAbove('Equipe').filter(hasBackground).map(describeBox)).toEqual(
      []
    )
    expect(boxesAbove('Dev').filter(hasBackground).map(describeBox)).toEqual([])
  })

  it('its rooms still follow it, right under it', async () => {
    await renderRooms(projet())

    const names = screen
      .getAllByTestId('room-name')
      .map(name => name.textContent)
    const at = names.indexOf('Projet')
    expect(names.slice(at + 1, at + 5).sort()).toEqual([
      'Annonces',
      'Design',
      'Dev',
      'Random'
    ])
  })
})

describe('the summary under the name of a space', () => {
  it('open, says how many rooms it holds: « 4 rooms »', async () => {
    await renderRooms(projet())

    expect(summaryOf('Projet').textContent).toBe('4 rooms')
  })

  it('open, in French: « 4 salons »', async () => {
    await renderRooms(projet(), 'fr')

    await waitFor(() => {
      expect(summaryOf('Projet').textContent).toBe('4 salons')
    })
  })

  it('open, says « 1 room » for a single room', async () => {
    await renderRooms([
      aSpace('Projet', now - 60 * MINUTE),
      aChannel('Dev', now - MINUTE, 'Projet')
    ])

    expect(summaryOf('Projet').textContent).toBe('1 room')
  })

  it('open, says nothing of unread even when its rooms have some', async () => {
    await renderRooms(projet())

    expect(summaryOf('Projet').textContent).not.toMatch(/unread/)
  })

  it('folded, adds the unread messages: « 4 rooms · 5 unread »', async () => {
    await renderRooms(projet())

    await fold('Projet', 'Annonces')

    expect(summaryOf('Projet').textContent).toBe('4 rooms · 5 unread')
  })

  it('folded, in French: « 4 salons · 5 non lus »', async () => {
    await renderRooms(projet(), 'fr')
    await screen.findByRole('button', { name: 'Masquer les salons de Projet' })

    fireEvent.click(
      screen.getByRole('button', { name: 'Masquer les salons de Projet' })
    )
    await waitFor(() => {
      expect(screen.queryByText('Annonces')).toBeNull()
    })

    expect(summaryOf('Projet').textContent).toBe('4 salons · 5 non lus')
  })

  it('folded, sets the unread part apart, to draw it in primary', async () => {
    await renderRooms(projet())

    await fold('Projet', 'Annonces')

    expect(within(summaryOf('Projet')).getByText('5 unread')).toBeTruthy()
  })

  const mentioned = (): RoomListEntry[] =>
    projet().map(entry =>
      entry.room.name === 'Annonces'
        ? { ...entry, unread: { unreadCount: 3, mentionCount: 1 } }
        : entry
    )
  const mentionOf = (summary: HTMLElement): HTMLElement | null =>
    within(summary)
      .queryAllByRole('img', { name: /mention/i })
      .find(element => element.textContent === '@') ?? null

  it('folded with a mention, ends with « @ »: « 4 rooms · 5 unread · @ »', async () => {
    await renderRooms(mentioned())

    await fold('Projet', 'Annonces')

    expect(summaryOf('Projet').textContent).toBe('4 rooms · 5 unread · @')
    expect(mentionOf(summaryOf('Projet'))).not.toBeNull()
  })

  it('folded with a mention, in French: « 4 salons · 5 non lus · @ »', async () => {
    await renderRooms(mentioned(), 'fr')
    await screen.findByRole('button', { name: 'Masquer les salons de Projet' })

    fireEvent.click(
      screen.getByRole('button', { name: 'Masquer les salons de Projet' })
    )
    await waitFor(() => {
      expect(screen.queryByText('Annonces')).toBeNull()
    })

    expect(summaryOf('Projet').textContent).toBe('4 salons · 5 non lus · @')
    expect(mentionOf(summaryOf('Projet'))).not.toBeNull()
  })

  it('folded without a mention, has no « @ »', async () => {
    await renderRooms(projet())

    await fold('Projet', 'Annonces')

    expect(summaryOf('Projet').textContent).not.toContain('@')
  })

  it('open, shows no « @ » even with a mention under it', async () => {
    await renderRooms(mentioned())

    expect(summaryOf('Projet').textContent).toBe('4 rooms')
  })

  it('folded with nothing unread, stays « 4 rooms »', async () => {
    await renderRooms([
      aSpace('Projet', now - 60 * MINUTE),
      aChannel('Annonces', now - 5 * MINUTE, 'Projet'),
      aChannel('Dev', now - 4 * MINUTE, 'Projet'),
      aChannel('Design', now - 3 * MINUTE, 'Projet'),
      aChannel('Random', now - 2 * MINUTE, 'Projet')
    ])

    await fold('Projet', 'Annonces')

    expect(summaryOf('Projet').textContent).toBe('4 rooms')
  })

  const oneUnread = (): RoomListEntry[] => [
    aSpace('Projet', now - 60 * MINUTE),
    aChannel('Dev', now - MINUTE, 'Projet', 1)
  ]

  it('folded with a single unread message: « 1 room · 1 unread »', async () => {
    await renderRooms(oneUnread())

    await fold('Projet', 'Dev')

    expect(summaryOf('Projet').textContent).toBe('1 room · 1 unread')
  })

  it('folded with a single unread message, in French: « 1 salon · 1 non lu »', async () => {
    await renderRooms(oneUnread(), 'fr')
    await screen.findByRole('button', { name: 'Masquer les salons de Projet' })

    fireEvent.click(
      screen.getByRole('button', { name: 'Masquer les salons de Projet' })
    )
    await waitFor(() => {
      expect(screen.queryByText('Dev')).toBeNull()
    })

    expect(summaryOf('Projet').textContent).toBe('1 salon · 1 non lu')
  })
})

describe('what the row of a space no longer shows (reverses D777)', () => {
  it('no date, open', async () => {
    await renderRooms(projet())

    expect(within(rowOf('Projet')).queryByTestId('room-time')).toBeNull()
  })

  it('no date, folded', async () => {
    await renderRooms([
      aSpace('Projet', now - 60 * MINUTE),
      aChannel('Dev', now - 2 * MINUTE, 'Projet')
    ])

    await fold('Projet', 'Dev')

    expect(within(rowOf('Projet')).queryByTestId('room-time')).toBeNull()
  })

  it('no unread badge once folded: the summary tells it', async () => {
    await renderRooms(projet())

    await fold('Projet', 'Annonces')

    const row = rowOf('Projet')
    expect(within(row).queryByTestId('unread-badge')).toBeNull()
    expect(within(row).queryByTestId('unread-dot')).toBeNull()
  })

  it('no « + » on the row, even for whoever may add a room', async () => {
    await renderRooms(projet())
    await new Promise(resolve => setTimeout(resolve, 50))

    const row = rowOf('Projet')
    expect(within(row).queryByTestId('add-to')).toBeNull()
    expect(
      within(row).queryByRole('button', { name: 'Add to Projet' })
    ).toBeNull()
  })
})

describe('the pin of a space', () => {
  it('shows after the name of a pinned space', async () => {
    await renderRooms([
      { ...aSpace('Projet', now - 60 * MINUTE), tag: 'favourite' },
      aChannel('Dev', now - MINUTE, 'Projet')
    ])

    const rows = screen
      .getAllByTestId('room-name')
      .filter(name => name.textContent === 'Projet')
    expect(rows.length).toBeGreaterThan(0)
    expect(
      within(document.body).getByRole('img', { name: 'Favourite' })
    ).toBeTruthy()
  })

  it('does not show on a space that is not pinned', async () => {
    await renderRooms(projet())

    expect(
      within(rowOf('Projet')).queryByRole('img', { name: 'Favourite' })
    ).toBeNull()
  })
})

describe('the chevron of a space', () => {
  it('reads as open while its rooms show, and folds them', async () => {
    await renderRooms(projet())
    const chevron = screen.getByRole('button', {
      name: 'Hide the rooms of Projet'
    })
    expect(chevron.getAttribute('aria-expanded')).toBe('true')

    fireEvent.click(chevron)

    await waitFor(() => {
      expect(screen.queryByText('Dev')).toBeNull()
    })
  })

  it('unfolds them again', async () => {
    await renderRooms(projet())
    await fold('Projet', 'Dev')

    const chevron = screen.getByRole('button', {
      name: 'Show the rooms of Projet'
    })
    expect(chevron.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(chevron)

    expect(await screen.findByText('Dev')).toBeTruthy()
  })
})

describe('the rooms of a space', () => {
  it('each read room shows its date at the right', async () => {
    await renderRooms(projet())

    for (const name of ['Design', 'Random']) {
      const row = rowOf(name)
      expect(within(row).getByTestId('room-time').textContent).toMatch(/\d/)
    }
  })
})

describe('« Create in space » after the rooms of a space', () => {
  const lastNavigation = (): { path: string; parent: string | null } => {
    const target = (mockNavigate.mock.calls as unknown[][]).at(-1)?.[0]
    if (typeof target !== 'string') throw new Error('no navigation')
    const url = new URL(target, 'http://localhost')
    return { path: url.pathname, parent: url.searchParams.get('parent') }
  }

  it('shows after the rooms of an open space, for whoever may add one', async () => {
    await renderRooms(projet())

    const line = await findAddRoom(document.body)
    for (const name of ['Annonces', 'Dev', 'Design', 'Random']) {
      expect(
        rowOf(name).compareDocumentPosition(line) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
    }
  })

  it('reads « Ajouter un salon » in French', async () => {
    await renderRooms(projet(), 'fr')

    await waitFor(() => {
      expect(addRoomIn(document.body, /Ajouter un salon/)).not.toBeNull()
    })
  })

  it('is named « Create in space <space> », and still reads « Create in space »', async () => {
    await renderRooms(projet())

    const line = await waitFor(() =>
      within(document.body).getByRole('button', {
        name: 'Create in space Projet'
      })
    )
    expect(line.textContent).toBe('Create in space')
  })

  it('is named « Ajouter un salon dans <space> » in French', async () => {
    await renderRooms(projet(), 'fr')

    const line = await waitFor(() =>
      within(document.body).getByRole('button', {
        name: 'Ajouter un salon dans Projet'
      })
    )
    expect(line.textContent).toBe('Ajouter un salon')
  })

  it('with a sub-space, each line names its own space', async () => {
    await renderRooms([
      aSpace('Projet', now - 60 * MINUTE),
      aChannel('Annonces', now - 5 * MINUTE, 'Projet'),
      listed('Equipe', now - 4 * MINUTE, {
        isSpace: true,
        parentSpaceIds: ['!Projet']
      }),
      aChannel('Dev', now - 3 * MINUTE, 'Equipe')
    ])

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Create in space Projet' })
      ).toBeTruthy()
      expect(
        screen.getByRole('button', { name: 'Create in space Equipe' })
      ).toBeTruthy()
    })
    expect(
      screen.queryAllByRole('button', { name: /^Create in space$/ })
    ).toHaveLength(0)
  })

  it('is not there for a member who may not add a room', async () => {
    mockPermissions.canAddChildren = false
    await renderRooms(projet())
    await new Promise(resolve => setTimeout(resolve, 50))

    expect(addRoomIn(document.body, /Create in space/)).toBeNull()
    expect(screen.queryByText('Create in space')).toBeNull()
  })

  it('is not there once the space is folded', async () => {
    await renderRooms(projet())
    await waitFor(() => {
      expect(addRoomIn(document.body, /Create in space/)).not.toBeNull()
    })

    await fold('Projet', 'Dev')

    await waitFor(() => {
      expect(screen.queryByText('Create in space')).toBeNull()
    })
  })

  it('opens Create in that space, beside the open room', async () => {
    await renderRooms(projet())
    const line = await findAddRoom(document.body)

    fireEvent.click(line)

    expect(lastNavigation()).toEqual({
      path: '/rooms/!room0/new',
      parent: '!Projet'
    })
  })

  it('opens Create in that space when no room is open', async () => {
    mockRoute.path = '/'
    await renderRooms(projet())
    const line = await findAddRoom(document.body)

    fireEvent.click(line)

    expect(lastNavigation()).toEqual({ path: '/new', parent: '!Projet' })
  })
})
