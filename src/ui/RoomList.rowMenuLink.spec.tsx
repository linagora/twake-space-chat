/** @jest-environment jsdom */
// Need of 2026-11-28 (Clément): the menu of a row of the room list (a right
// click on the row, or its « … », D231) gets « Copy link » on a group or a
// space: the share link of the room info (D162: its alias, else its id with
// the server to join through), copied with a confirmation. A space row also
// gets « New group » (fr « Nouveau groupe »: the space is the context of the
// menu, a short label on one line, Clément 2026-11-28 after a ui-auditor run
// saw « Create a group in <space> » wrap), which opens the group creation with
// that space as parent, for whoever may add a room to it (the check of its
// « + », D822). A direct message gets neither.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { I18nProvider } from '@/app/i18n'
import { type RoomInfo } from '@/domain/message'
import { NO_PERMISSIONS } from '@/domain/roomManagement'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'
import { withToasts } from '@/test/withToasts'

import { RoomList } from './RoomList'

const mockNavigate = jest.fn()
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/rooms/!open', search: '', state: null }),
  useMatch: () => null,
  useNavigate: () => mockNavigate
}))
jest.mock('./useMyBot', () => ({ useMyAssistantRoomId: () => null }))
jest.mock('./useFolders', () => ({
  useFolders: () => ({ folders: [], remove: () => Promise.resolve() }),
  folderLabel: () => '',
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
jest.mock('./InvitesSection', () => ({ InvitesSection: () => null }))
// Its search field needs the i18n of twake-mui; the rows are under test
jest.mock('@/ds/SidebarHeader/SidebarHeader', () => ({
  SidebarHeader: () => null
}))

const ALPHA = '!alpha:localhost'
const BETA = '!beta:localhost'
const TEAM = '!team:localhost'
const DEV = '!dev:localhost'
const BOB = '!bob:localhost'
const origin = window.location.origin

const writeText = jest.fn<Promise<void>, [string]>()

const infoOf = (
  roomId: string,
  name: string,
  overrides: Partial<RoomInfo> = {}
): RoomInfo => ({
  roomId,
  name,
  avatarUrl: null,
  memberCount: 3,
  description: null,
  shareAlias: null,
  shareVia: ['localhost'],
  notificationLevel: 'all',
  ...overrides
})

function renderList(
  lang: 'en' | 'fr' = 'en',
  prepare: (repository: InMemoryChatRepository) => void = () => undefined
): InMemoryAnalytics {
  stubMediaBrowser()
  performance.getEntriesByName = () => []
  performance.mark = () => ({}) as PerformanceMark
  Object.assign(navigator, { clipboard: { writeText } })
  const repository = new InMemoryChatRepository({
    rooms: [
      // Alpha: the user may add rooms to it; Beta: not
      aRoom({ id: ALPHA, name: 'Alpha', isSpace: true }),
      aRoom({ id: BETA, name: 'Beta', isSpace: true }),
      aRoom({ id: DEV, name: 'Dev', parentSpaceIds: [ALPHA] }),
      aRoom({ id: TEAM, name: 'Team', kind: 'discussion' }),
      aRoom({
        id: BOB,
        name: 'Bob',
        kind: 'direct',
        directUserId: '@bob:localhost'
      })
    ],
    infos: [
      infoOf(ALPHA, 'Alpha', { shareAlias: '#alpha:localhost' }),
      infoOf(BETA, 'Beta'),
      infoOf(DEV, 'Dev'),
      infoOf(TEAM, 'Team'),
      infoOf(BOB, 'Bob')
    ],
    messages: {}
  })
  repository.syncState = 'ready'
  prepare(repository)
  const management = new InMemoryRoomManagement()
  management.permissions.set(ALPHA, { ...NO_PERMISSIONS, canAddChildren: true })
  management.permissions.set(BETA, { ...NO_PERMISSIONS, canAddChildren: false })
  const analytics = new InMemoryAnalytics()
  analytics.setConsent(true)
  renderInChatApp(
    <I18nProvider lang={lang}>{withToasts(<RoomList />)}</I18nProvider>,
    repository,
    management,
    {},
    { analytics }
  )
  return analytics
}

/** The row of the list that bears that name. */
async function rowOf(name: string): Promise<HTMLElement> {
  const label = await screen.findByText(name, {
    selector: '[data-testid="room-name"], [data-testid="room-name"] *'
  })
  const row = label.closest('li')
  if (!row) throw new Error(`no row for ${name}`)
  return row
}

/** Opens the menu of a row by a right click on it, as D231 says. */
async function rightClick(name: string): Promise<HTMLElement> {
  fireEvent.contextMenu(await rowOf(name), { clientX: 40, clientY: 40 })
  return screen.findByRole('menu')
}

/** Opens the menu of a row by its « … », the way of the keyboard. */
async function openByButton(name: string, label: string): Promise<HTMLElement> {
  const row = await rowOf(name)
  fireEvent.click(within(row).getByRole('button', { name: label }))
  return screen.findByRole('menu')
}

const itemNames = (menu: HTMLElement): string[] =>
  within(menu)
    .getAllByRole('menuitem')
    .map(item => item.textContent.trim())

/** Where the last navigation went: its path and the parent it names. */
const lastNavigation = (): { path: string; parent: string | null } => {
  const target = (mockNavigate.mock.calls as unknown[][]).at(-1)?.[0]
  if (typeof target !== 'string') throw new Error('no navigation')
  const url = new URL(target, 'http://localhost')
  return { path: url.pathname, parent: url.searchParams.get('parent') }
}

beforeEach(() => {
  writeText.mockReset()
  writeText.mockResolvedValue(undefined)
  mockNavigate.mockClear()
})

describe('« Copy link » in the menu of a row of the room list', () => {
  it('a group row offers « Copy link »', async () => {
    renderList()

    const menu = await rightClick('Team')

    expect(
      within(menu).getByRole('menuitem', { name: 'Copy link' })
    ).toBeTruthy()
  })

  it('a channel of a space offers « Copy link » too', async () => {
    renderList()

    const menu = await rightClick('Dev')

    expect(
      within(menu).getByRole('menuitem', { name: 'Copy link' })
    ).toBeTruthy()
  })

  it('is there when the menu opens by its « … » button as well', async () => {
    renderList()

    const menu = await openByButton('Team', 'Options of Team')

    expect(
      within(menu).getByRole('menuitem', { name: 'Copy link' })
    ).toBeTruthy()
  })

  it('copies the link of a group without an alias: its id, through its server', async () => {
    renderList()
    const menu = await rightClick('Team')

    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Copy link' }))

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        `${origin}/rooms/${encodeURIComponent(TEAM)}?via=localhost`
      )
    })
  })

  // Safari refuses navigator.clipboard.writeText once an await has run in the
  // click (no user gesture left): the link must be known when the menu shows,
  // and written in the click itself.
  it('copies within the click itself, once the menu shows its link ready', async () => {
    renderList()
    const menu = await rightClick('Team')
    const item = within(menu).getByRole('menuitem', { name: 'Copy link' })
    await waitFor(() => {
      expect(item.getAttribute('aria-disabled')).not.toBe('true')
    })
    // Leave the info time to arrive, as a user would before clicking
    await act(() => new Promise(resolve => setTimeout(resolve, 50)))

    fireEvent.click(item)

    expect(writeText).toHaveBeenCalledWith(
      `${origin}/rooms/${encodeURIComponent(TEAM)}?via=localhost`
    )
  })

  it('shows « Copy link » disabled while the link of the room is not known yet', async () => {
    renderList('en', repository => {
      repository.fetchRoomInfo = () => new Promise(() => undefined)
    })
    const menu = await rightClick('Team')

    const item = within(menu).getByRole('menuitem', { name: 'Copy link' })
    expect(item.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(item)
    expect(writeText).not.toHaveBeenCalled()
  })

  it('says « Link copied » once the link is copied, and the menu closes', async () => {
    renderList()
    const menu = await rightClick('Team')

    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Copy link' }))

    expect(await screen.findByText('Link copied')).toBeTruthy()
    await waitFor(() => {
      expect(screen.queryByRole('menu')).toBeNull()
    })
    // A confirmation, not an error: it goes by itself, nothing to close
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull()
  })

  it('says the browser refused in an error toast when the clipboard refuses, and nothing claims a copy', async () => {
    writeText.mockRejectedValue(new Error('denied'))
    renderList()
    const menu = await rightClick('Team')

    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Copy link' }))

    expect(
      await screen.findByText('The browser refused to copy the link')
    ).toBeTruthy()
    expect(screen.queryByText('Link copied')).toBeNull()
    // An error toast, which stays until closed (errors as toasts)
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy()
  })

  it('counts the copy as « room_link_copied » of that room, by the pointer', async () => {
    const analytics = renderList()
    const menu = await rightClick('Team')

    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Copy link' }))

    await waitFor(() => {
      expect(
        analytics.events.filter(event => event.name === 'room_link_copied')
      ).toEqual([{ name: 'room_link_copied', roomId: TEAM, input: 'pointer' }])
    })
  })

  it('reads « Copier le lien » in French and confirms « Lien copié »', async () => {
    renderList('fr')
    const menu = await rightClick('Team')

    fireEvent.click(
      within(menu).getByRole('menuitem', { name: 'Copier le lien' })
    )

    expect(await screen.findByText('Lien copié')).toBeTruthy()
  })

  it('a space row offers « Copy link », which copies the link of the space by its alias', async () => {
    renderList()
    const menu = await rightClick('Alpha')

    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Copy link' }))

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        `${origin}/rooms/${encodeURIComponent('#alpha:localhost')}`
      )
    })
  })

  it('a space the user may not add to still offers « Copy link »', async () => {
    renderList()

    const menu = await rightClick('Beta')

    expect(
      within(menu).getByRole('menuitem', { name: 'Copy link' })
    ).toBeTruthy()
  })

  it('a direct message row offers no « Copy link »', async () => {
    renderList()

    const menu = await rightClick('Bob')

    expect(within(menu).queryByRole('menuitem', { name: 'Copy link' })).toBe(
      null
    )
  })
})

/** The « New group » item of a menu, by what it shows. */
const newGroupItem = (menu: HTMLElement, label = 'New group'): HTMLElement => {
  const item = within(menu)
    .getAllByRole('menuitem')
    .find(element => element.textContent.trim() === label)
  if (!item) throw new Error(`no « ${label} » in ${itemNames(menu).join(', ')}`)
  return item
}

const offersGroup = (menu: HTMLElement): boolean =>
  itemNames(menu).some(name => /new group|create a group/i.test(name))

describe('« New group » in the menu of a space row', () => {
  it('is offered on a space the user may add a room to', async () => {
    renderList()

    const menu = await rightClick('Alpha')

    expect(newGroupItem(menu)).toBeTruthy()
  })

  it('reads « New group » alone, without the name of the space', async () => {
    renderList()

    const menu = await rightClick('Alpha')

    expect(itemNames(menu)).toContain('New group')
    expect(itemNames(menu).some(name => name.includes('Alpha'))).toBe(false)
  })

  it('reads « Nouveau groupe » in French', async () => {
    renderList('fr')

    const menu = await rightClick('Alpha')

    expect(newGroupItem(menu, 'Nouveau groupe')).toBeTruthy()
  })

  it('opens the creation of a group with that space as parent, beside the open room', async () => {
    renderList()
    const menu = await rightClick('Alpha')

    act(() => {
      fireEvent.click(newGroupItem(menu))
    })

    expect(lastNavigation()).toEqual({
      path: '/rooms/!open/new/group',
      parent: ALPHA
    })
  })

  it('is not offered on a space the user may not add a room to', async () => {
    renderList()
    // The rights are known: the « + » of Alpha shows, the one of Beta not
    await screen.findByRole('button', { name: 'Add to Alpha' })
    expect(screen.queryByRole('button', { name: 'Add to Beta' })).toBeNull()

    const menu = await rightClick('Beta')

    expect(offersGroup(menu)).toBe(false)
  })

  it('is not offered on a group row', async () => {
    renderList()

    const menu = await rightClick('Team')

    expect(offersGroup(menu)).toBe(false)
  })

  it('is not offered on a channel inside the space', async () => {
    renderList()

    const menu = await rightClick('Dev')

    expect(offersGroup(menu)).toBe(false)
  })

  it('is not offered on a direct message row', async () => {
    renderList()

    const menu = await rightClick('Bob')

    expect(offersGroup(menu)).toBe(false)
  })
})
