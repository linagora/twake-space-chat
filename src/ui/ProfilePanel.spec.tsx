/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type Contact } from '@/domain/contact'
import {
  NO_PERMISSIONS,
  type RoomMemberDetail,
  type RoomPermissions
} from '@/domain/roomManagement'
import { MAX_NAME_LENGTH } from '@/domain/text'
import { HERO_AVATAR_SIZE } from '@/ds/heroAvatar'
import { aRoom } from '@/test/builders'
import { px } from '@/test/cssPx'
import { InMemoryBotProvisioning } from '@/test/fakes/InMemoryBotProvisioning'
import { InMemoryCalendarAvailability } from '@/test/fakes/InMemoryCalendarAvailability'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryPresence } from '@/test/fakes/InMemoryPresence'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'
import { saidTimes } from '@/test/saidTimes'
import { withToasts } from '@/test/withToasts'

import { ProfilePanel } from './ProfilePanel'
import { ChatAppProvider } from './chatAppContext'

const mockNavigate = jest.fn()
const mockSetSearchParams = jest.fn<
  undefined,
  [(params: URLSearchParams) => URLSearchParams]
>()
jest.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: '/' }),
  useSearchParams: () => [new URLSearchParams(), mockSetSearchParams]
}))
jest.mock('@/app/session', () => ({}))
jest.mock('./AppFrame', () => ({
  useOwnProfile: () => ({ name: 'Me', mxcUrl: null })
}))
jest.mock('./useMediaUrl', () => ({
  useMediaUrl: (mxcUrl: string | null) => (mxcUrl ? `blob:${mxcUrl}` : null)
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
const mockComposeMail = jest.fn()
jest.mock('./MailCompose', () => ({
  useComposeMail: () => mockComposeMail
}))

const ME = '@a:localhost'
const BOB = '@bob:localhost'
const BOT = '@bot_a:localhost'

const member = (
  userId: string,
  name: string,
  overrides: Partial<RoomMemberDetail> = {}
): RoomMemberDetail => ({
  userId,
  name,
  avatarUrl: null,
  powerLevel: 0,
  role: 'member',
  isInvited: false,
  isBot: false,
  isReadOnly: false,
  isCreator: false,
  isOwner: false,
  ...overrides
})

const bobContact = (overrides: Partial<Contact> = {}): Contact => ({
  userId: BOB,
  displayName: 'Bob',
  firstName: 'Bob',
  lastName: '',
  avatarUrl: null,
  emails: [],
  phones: [],
  ...overrides
})

interface Setup {
  userId?: string
  shown?: RoomMemberDetail
  isDirect?: boolean
  canRemove?: boolean
  permissions?: Partial<RoomPermissions>
  status?: string
  isOnline?: boolean
  isDoNotDisturb?: boolean
  contacts?: readonly Contact[]
  myBot?: boolean
  botDevice?: 'verified' | 'unsigned' | 'untouched'
  sharedGroup?: boolean
  commonSettingsUrl?: string
  hasCalls?: boolean
  directory?: InMemoryDirectory
  calendar?: InMemoryCalendarAvailability
}

interface Rendered {
  repository: InMemoryChatRepository
  rooms: InMemoryRoomManagement
  onClose: jest.Mock
  watched: unknown[][]
}

function renderPanel(setup: Setup = {}): Rendered {
  const userId = setup.userId ?? BOB
  const shown = setup.shown ?? member(BOB, 'Bob')
  const repository = new InMemoryChatRepository({
    rooms: [
      aRoom({
        id: '!r',
        name: setup.isDirect ? shown.name : 'Team',
        kind: setup.isDirect ? 'direct' : 'discussion'
      }),
      ...(setup.sharedGroup ? [aRoom({ id: '!other', name: 'Other' })] : [])
    ]
  })
  const rooms = new InMemoryRoomManagement(ME)
  rooms.members.set('!r', [member(ME, 'Me'), shown])
  if (setup.sharedGroup) {
    rooms.members.set('!other', [
      member(ME, 'Me'),
      shown,
      member('@carol:localhost', 'Carol')
    ])
  }
  rooms.permissions.set('!r', {
    ...NO_PERMISSIONS,
    canRemove: setup.canRemove ?? false,
    ownPowerLevel: 100,
    ...setup.permissions
  })
  const presence = new InMemoryPresence()
  const watched: unknown[][] = []
  presence.subscribeShown = (...watch: unknown[]) => {
    watched.push(watch)
    return () => undefined
  }
  if (setup.status) presence.statuses.set(userId, setup.status)
  if (setup.isOnline) {
    presence.presences.set(userId, {
      isOnline: true,
      isAway: false,
      isDoNotDisturb: false,
      lastActiveAt: null
    })
  }
  if (setup.isDoNotDisturb) {
    presence.presences.set(userId, {
      isOnline: false,
      isAway: true,
      isDoNotDisturb: true,
      lastActiveAt: null
    })
  }
  const encryption = new InMemoryEncryption({ validKey: 'k' })
  if (setup.botDevice === 'unsigned') {
    encryption.unsignedDevices.add(`${BOT}/BOTDEVICE`)
  }
  if (setup.botDevice && setup.botDevice !== 'untouched') {
    void encryption.saveTrustedDevice(BOT, 'BOTDEVICE', 'master')
  }
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: rooms,
    encryption,
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    presence,
    ...(setup.calendar && { calendarAvailability: setup.calendar }),
    commonSettingsUrl: setup.commonSettingsUrl ?? null,
    ...(setup.hasCalls === false
      ? {}
      : { calls: new InMemoryCalls(), callMedia: new InMemoryCallMedia() }),
    ...(setup.directory
      ? { directory: setup.directory }
      : setup.contacts
        ? { directory: new InMemoryDirectory({ contacts: setup.contacts }) }
        : {}),
    ...(setup.myBot
      ? {
          botProvisioning: new InMemoryBotProvisioning({
            userId: BOT,
            deviceId: 'BOTDEVICE',
            masterKey: 'master'
          })
        }
      : {})
  })
  const onClose = jest.fn()
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
        {withToasts(
          <ProfilePanel roomId="!r" userId={userId} onClose={onClose} />
        )}
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return { repository, rooms, onClose, watched }
}

function renderProfile(
  avatarUrl: string | null = null,
  status: string | null = null
): void {
  renderPanel({
    shown: member(BOB, 'Bob', { avatarUrl }),
    canRemove: true,
    ...(status === null ? {} : { status })
  })
}

function lastSearchParams(): URLSearchParams {
  const update = mockSetSearchParams.mock.calls.at(-1)?.[0]
  if (!update) throw new Error('setSearchParams was not called')
  return update(new URLSearchParams())
}

async function shown(name = 'Bob'): Promise<HTMLElement> {
  await screen.findByRole('heading', { name: new RegExp(`^${name}`) })
  return screen.getByTestId('profile-panel')
}

beforeEach(() => {
  mockNavigate.mockClear()
  mockSetSearchParams.mockClear()
  mockComposeMail.mockClear()
})

function expectOnOneLine(label: HTMLElement, value: HTMLElement): void {
  let row: HTMLElement | null = label.parentElement
  while (row && !row.contains(value)) row = row.parentElement
  if (!row) throw new Error('label and value share no ancestor')
  const own = (el: HTMLElement): HTMLElement => {
    let at: HTMLElement = el
    while (at.parentElement && at.parentElement !== row) at = at.parentElement
    return at
  }
  const style = getComputedStyle(row)
  expect(style.display).toBe('flex')
  expect(['row', '']).toContain(style.flexDirection)
  expect(style.flexWrap).not.toBe('wrap')
  expect(own(label)).not.toBe(own(value))
}

describe('ProfilePanel', () => {
  it('offers to remove a member just before blocking, not first', async () => {
    renderProfile()

    const remove = await screen.findByTestId('profile-remove')
    const block = screen.getByTestId('profile-ignore')
    expect(remove.nextElementSibling).toBe(block)
  })

  it('shows the picture of a member, not their initials', async () => {
    renderProfile('mxc://server/bob')

    await screen.findByTestId('profile-remove')
    await waitFor(() => {
      expect(
        document.querySelector('img[src="blob:mxc://server/bob"]')
      ).not.toBeNull()
    })
  })

  it('a long status with no space in it breaks over lines, never past the pane', async () => {
    const status = 'MMMMHHHH'.repeat(10)
    renderProfile(null, status)

    const shown = await screen.findByTestId('profile-status')
    expect(shown.textContent).toBe(status)
    expect(breaksAnywhere(shown)).toBe(true)
  })

  it('watches the presence of its person as a priority', async () => {
    const { watched } = renderPanel({ status: 'Lunch' })

    await screen.findByTestId('profile-status')
    expect(watched).toContainEqual([BOB, { priority: true }])
  })

  describe('the busy line', () => {
    const H = 3_600_000
    const busyNow = (): InMemoryCalendarAvailability => {
      const calendar = new InMemoryCalendarAvailability()
      calendar.setBusy('bob@twake.test', [
        { start: Date.now() - H, end: Date.now() + H }
      ])
      return calendar
    }
    const withAddress = [bobContact({ emails: ['bob@twake.test'] })]

    it('says that the person is in a meeting, with the time it ends', async () => {
      renderPanel({ contacts: withAddress, calendar: busyNow() })

      const line = await screen.findByTestId('profile-busy')
      expect(line.textContent).toBe('status.busyUntil')
    })

    it('says nothing of a person who is free now', async () => {
      const calendar = new InMemoryCalendarAvailability()
      calendar.setBusy('bob@twake.test', [
        { start: Date.now() + H, end: Date.now() + 2 * H }
      ])
      renderPanel({ contacts: withAddress, calendar, status: 'Lunch' })

      await screen.findByTestId('profile-status')
      await waitFor(() => {
        expect(calendar.asked.length).toBeGreaterThan(0)
      })
      expect(screen.queryByTestId('profile-busy')).toBeNull()
    })

    it('says nothing of a person with no address, and asks the calendar nothing', async () => {
      const calendar = busyNow()
      renderPanel({
        contacts: [bobContact({ emails: [] })],
        calendar,
        status: 'Lunch'
      })

      await screen.findByTestId('profile-status')
      expect(screen.queryByTestId('profile-busy')).toBeNull()
      expect(calendar.asked).toEqual([])
    })

    it('changes nothing without the calendar of the deployment', async () => {
      renderPanel({ contacts: withAddress, status: 'Lunch' })

      expect((await screen.findByTestId('profile-status')).textContent).toBe(
        'Lunch'
      )
      expect(screen.queryByTestId('profile-busy')).toBeNull()
    })

    it('shows no error when the calendar cannot be reached', async () => {
      const calendar = busyNow()
      calendar.breakService()
      renderPanel({ contacts: withAddress, calendar, status: 'Lunch' })

      await screen.findByTestId('profile-status')
      await waitFor(() => {
        expect(calendar.asked.length).toBeGreaterThan(0)
      })
      expect(screen.queryByTestId('profile-busy')).toBeNull()
      expect(screen.queryByRole('alert')).toBeNull()
    })

    it('reads the calendar again while the person stays shown', async () => {
      jest.useFakeTimers({ advanceTimers: true })
      try {
        const calendar = busyNow()
        renderPanel({ contacts: withAddress, calendar })
        await screen.findByTestId('profile-busy')
        const before = calendar.asked.length

        await act(async () => {
          await jest.advanceTimersByTimeAsync(60_000)
        })

        await waitFor(() => {
          expect(calendar.asked.length).toBeGreaterThan(before)
        })
      } finally {
        jest.useRealTimers()
      }
    })
  })

  describe('the role of a member', () => {
    const mayAssign = { canSetLevels: true, ownPowerLevel: 100 }

    it('is a selector the user can open when they may change it', async () => {
      renderPanel({ permissions: mayAssign })

      const select = await screen.findByTestId('role-select')
      fireEvent.click(select)
      expect(
        await screen.findByRole('menuitem', { name: 'permissions.moderator' })
      ).toBeTruthy()
    })

    it('shows « Role » and its selector on one line, not the value under the label', async () => {
      renderPanel({ permissions: mayAssign })

      const select = await screen.findByTestId('role-select')
      expectOnOneLine(await screen.findByText('profile.role'), select)
    })

    it('shows « Role » and a fixed value on one line too', async () => {
      renderPanel({
        shown: member(BOB, 'Bob', { powerLevel: 100, role: 'admin' }),
        permissions: mayAssign
      })

      const value = await screen.findByText('permissions.admin')
      expectOnOneLine(await screen.findByText('profile.role'), value)
    })

    it('stays a fixed text for the creator of the room, whoever asks', async () => {
      renderPanel({
        shown: member(BOB, 'Bob', {
          isCreator: true,
          isOwner: true,
          powerLevel: 100,
          role: 'admin'
        }),
        permissions: mayAssign
      })

      expect(await screen.findByText('permissions.owner')).toBeTruthy()
      expect(screen.queryByTestId('role-select')).toBeNull()
    })

    it("stays a fixed text for a member of a level as high as the user's", async () => {
      renderPanel({
        shown: member(BOB, 'Bob', { powerLevel: 100, role: 'admin' }),
        permissions: mayAssign
      })

      expect(await screen.findByText('permissions.admin')).toBeTruthy()
      expect(screen.queryByTestId('role-select')).toBeNull()
    })
  })
})

describe('Profile of an author in a group', () => {
  it('is titled « Contact info », and the title takes the focus on open', async () => {
    renderPanel()

    const title = await screen.findByRole('heading', {
      name: 'info.title.contact'
    })
    await waitFor(() => {
      expect(document.activeElement).toBe(title)
    })
  })

  it('shows the name, the status and whether the person is online', async () => {
    renderPanel({ status: 'On holiday', isOnline: true })

    const panel = await shown()
    expect(
      (await within(panel).findByTestId('profile-status')).textContent
    ).toBe('On holiday')
    expect(
      (await within(panel).findByTestId('profile-presence')).textContent
    ).toBe('profile.online')
  })

  it('says Do not disturb under the name of a person who has it on, with the moon on the avatar', async () => {
    renderPanel({ isDoNotDisturb: true })

    const panel = await shown()
    expect(
      (await within(panel).findByTestId('profile-presence')).textContent
    ).toBe('status.dnd')
    expect(
      (await within(panel).findAllByTestId('presence-dot'))
        .at(0)
        ?.getAttribute('data-state')
    ).toBe('dnd')
  })

  it('offers Message, Video and Search, and no « More »', async () => {
    renderPanel({ contacts: [bobContact({ emails: ['bob@example.org'] })] })

    const panel = await shown()
    for (const name of ['info.message', 'info.video', 'info.search']) {
      expect(within(panel).getByRole('button', { name })).toBeTruthy()
    }
    await within(panel).findByTestId('profile-email-send')
    expect(
      within(panel).queryByRole('button', { name: 'info.moreTile' })
    ).toBeNull()
    expect(within(panel).queryByTestId('profile-more')).toBeNull()
  })

  it('Message opens the direct message with the person', async () => {
    const { rooms } = renderPanel()

    await shown()
    fireEvent.click(screen.getByRole('button', { name: 'info.message' }))
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        `/rooms/${encodeURIComponent(`!dm-${BOB}`)}`
      )
    })
    expect(rooms.directWith).toContain(BOB)
  })

  it('offers no Video without calls (D855)', async () => {
    renderPanel({ hasCalls: false })

    const panel = await shown()
    expect(
      within(panel).getByRole('button', { name: 'info.message' })
    ).toBeTruthy()
    expect(
      within(panel).queryByRole('button', { name: 'info.video' })
    ).toBeNull()
  })

  it('Video opens the direct message on the screen before the call', async () => {
    renderPanel()

    await shown()
    fireEvent.click(screen.getByRole('button', { name: 'info.video' }))
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        `/rooms/${encodeURIComponent(`!dm-${BOB}`)}?call=start`
      )
    })
  })

  it('Search opens the direct message on its search', async () => {
    renderPanel()

    await shown()
    fireEvent.click(screen.getByRole('button', { name: 'info.search' }))
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        `/rooms/${encodeURIComponent(`!dm-${BOB}`)}?search=1`
      )
    })
  })

  it('a direct message that cannot open says so, and the message can be closed', async () => {
    const { rooms } = renderPanel()
    rooms.failWith('request_failed')

    await shown()
    fireEvent.click(screen.getByRole('button', { name: 'info.message' }))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('chat.actionFailed')
    expect(mockNavigate).not.toHaveBeenCalled()
    fireEvent.click(within(alert).getByRole('button'))
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull()
    })
  })

  it('writes an e-mail from the card, with no menu and no « Mention »', async () => {
    renderPanel({
      shown: member(BOB, 'Bobby', { matrixName: 'Bob' }),
      contacts: [bobContact({ emails: ['bob@example.org'] })]
    })

    const panel = await shown('Bobby')
    fireEvent.click(await within(panel).findByTestId('profile-email-send'))
    expect(mockComposeMail).toHaveBeenCalledWith('bob@example.org')
    expect(
      within(panel).getByRole('button', { name: 'profile.addContact' })
    ).toBeTruthy()
    expect(screen.queryByRole('menu')).toBeNull()
    expect(screen.queryByText('profile.mention')).toBeNull()
  })

  it('reads the role of the member as a text when the user may not change it (D353, D727)', async () => {
    renderPanel({ shown: member(BOB, 'Bob', { role: 'moderator' }) })

    const panel = await shown()
    expect(within(panel).getByText('profile.role')).toBeTruthy()
    expect(within(panel).getByText('permissions.moderator')).toBeTruthy()
    expect(within(panel).queryByTestId('role-select')).toBeNull()
  })

  it('shows the creator as Owner in the profile', async () => {
    renderPanel({
      shown: member(BOB, 'Bob', {
        role: 'admin',
        powerLevel: 100,
        isCreator: true,
        isOwner: true
      })
    })

    const panel = await shown()
    expect(within(panel).getByText('permissions.owner')).toBeTruthy()
    expect(within(panel).queryByText('permissions.admin')).toBeNull()
  })

  it('shows an admin who is not the creator as Admin, never Owner', async () => {
    renderPanel({
      shown: member(BOB, 'Bob', { role: 'admin', powerLevel: 80 })
    })

    const panel = await shown()
    expect(within(panel).getByText('permissions.admin')).toBeTruthy()
    expect(within(panel).queryByText('permissions.owner')).toBeNull()
  })

  it('without the right to remove, no « Remove »', async () => {
    renderPanel()

    await shown()
    expect(screen.queryByTestId('profile-remove')).toBeNull()
    expect(screen.getByTestId('profile-ignore')).toBeTruthy()
  })

  it('removes the member after a confirmation, then closes', async () => {
    const { rooms, onClose } = renderPanel({ canRemove: true })

    await shown()
    fireEvent.click(await screen.findByTestId('profile-remove'))
    const confirm = await screen.findByRole('dialog')
    fireEvent.click(
      within(confirm).getByRole('button', { name: 'members.removeConfirm' })
    )
    await waitFor(() => {
      expect(rooms.removed).toEqual([{ roomId: '!r', userId: BOB }])
    })
    expect(onClose).toHaveBeenCalled()
  })

  it('the card gives the Matrix id with its copy, shares the contact, blocks after a confirmation', async () => {
    const { repository, rooms } = renderPanel()

    const panel = await shown()
    expect(within(panel).getByText(BOB)).toBeTruthy()
    expect(within(panel).getByTestId('copy-username')).toBeTruthy()
    expect(within(panel).getByTestId('share-contact')).toBeTruthy()
    fireEvent.click(within(panel).getByTestId('profile-ignore'))
    const confirm = await screen.findByRole('dialog')
    fireEvent.click(
      within(confirm).getByRole('button', { name: 'profile.ignore' })
    )
    await waitFor(() => {
      expect(repository.ignoredUsers).toContain(BOB)
    })
    expect(rooms.left).toEqual([])
  })

  it('lists the chats in common with the person, as list items only', async () => {
    renderPanel({ sharedGroup: true })

    const panel = await shown()
    const shared = await within(panel).findByTestId('shared-chats')
    expect(within(shared).getByText('Other')).toBeTruthy()
    for (const list of panel.querySelectorAll('ul, ol')) {
      for (const child of Array.from(list.children)) {
        expect(child.tagName).toBe('LI')
      }
    }
  })

  it('offers « Edit » for a person of the address book', async () => {
    renderPanel({ contacts: [bobContact({ contactId: 'c1' })] })

    await shown()
    expect(await screen.findByTestId('profile-edit')).toBeTruthy()
  })

  it('marks a bot as a bot', async () => {
    renderPanel({
      userId: '@bot_other:localhost',
      shown: member('@bot_other:localhost', 'Helper', { isBot: true })
    })

    const panel = await shown('Helper')
    await waitFor(() => {
      expect(saidTimes(panel, 'profile.bot')).toBe(1)
    })
  })

  it('names the heading by the name alone, and says « Bot » once beside it', async () => {
    renderPanel({
      userId: '@bot_other:localhost',
      shown: member('@bot_other:localhost', 'Helper', { isBot: true })
    })

    const panel = await shown('Helper')
    await waitFor(() => {
      expect(saidTimes(panel, 'profile.bot')).toBe(1)
    })
    expect(
      within(panel).getByRole('heading', { name: 'Helper' }).tagName
    ).toMatch(/^H[23]$/)
  })
})

describe('Profile of a bot that is not the assistant of the user', () => {
  const helper = (): Setup => ({
    userId: '@cguyon-bot:localhost',
    shown: member('@cguyon-bot:localhost', 'IA de Clément', { isBot: true })
  })

  it('says under its name that it is an automated account, beside the « Bot » badge', async () => {
    renderPanel(helper())

    const panel = await shown('IA de Clément')
    expect(await within(panel).findByTestId('bot-badge')).toBeTruthy()
    const note = within(panel).getByText('profile.botNote')
    expect(note.closest('[data-testid="profile-bot-note"]')).toBeTruthy()
  })

  it('offers no Message and no Video, only Search', async () => {
    renderPanel(helper())

    const panel = await shown('IA de Clément')
    expect(
      await within(panel).findByRole('button', { name: 'info.search' })
    ).toBeTruthy()
    expect(
      within(panel).queryByRole('button', { name: 'info.message' })
    ).toBeNull()
    expect(
      within(panel).queryByRole('button', { name: 'info.video' })
    ).toBeNull()
  })

  it('offers no Video in a direct message with it either', async () => {
    renderPanel({ ...helper(), isDirect: true })

    const panel = await shown('IA de Clément')
    expect(
      await within(panel).findByRole('button', { name: 'info.search' })
    ).toBeTruthy()
    expect(
      within(panel).queryByRole('button', { name: 'info.video' })
    ).toBeNull()
  })

  it('offers no Message even with an assistant of the user set up, when it is not that one', async () => {
    renderPanel({ ...helper(), myBot: true })

    const panel = await shown('IA de Clément')
    await within(panel).findByRole('button', { name: 'info.search' })
    await act(() => new Promise(resolve => setTimeout(resolve, 50)))
    expect(
      within(panel).queryByRole('button', { name: 'info.message' })
    ).toBeNull()
  })

  it('a person has no such note', async () => {
    renderPanel()

    const panel = await shown()
    await within(panel).findByRole('button', { name: 'info.video' })
    expect(within(panel).queryByText('profile.botNote')).toBeNull()
    expect(within(panel).queryByTestId('profile-bot-note')).toBeNull()
  })
})

describe('Profile of an author in a direct message', () => {
  it('offers no Message and no role: the user already writes to that person', async () => {
    renderPanel({
      isDirect: true,
      shown: member(BOB, 'Bob', { role: 'admin' })
    })

    await shown()
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'info.message' })).toBeNull()
    })
    expect(screen.queryByText('profile.role')).toBeNull()
    expect(screen.getByRole('button', { name: 'info.video' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'info.search' })).toBeTruthy()
  })

  it('Video and Search stay in the room: the screen before the call, then its search', async () => {
    renderPanel({ isDirect: true })

    await shown()
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'info.message' })).toBeNull()
    })
    fireEvent.click(screen.getByRole('button', { name: 'info.video' }))
    expect(lastSearchParams().get('call')).toBe('start')
    fireEvent.click(screen.getByRole('button', { name: 'info.search' }))
    expect(lastSearchParams().get('search')).toBe('1')
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('has no « More » there either, its card offers the address book', async () => {
    renderPanel({
      isDirect: true,
      contacts: [bobContact({ emails: ['bob@example.org'] })]
    })

    const panel = await shown()
    await within(panel).findByRole('button', { name: 'profile.addContact' })
    expect(
      within(panel).queryByRole('button', { name: 'info.moreTile' })
    ).toBeNull()
    expect(screen.queryByText('profile.mention')).toBeNull()
  })
})

describe('Own profile', () => {
  it('« Edit » goes to the common settings where the server allows no edit', async () => {
    renderPanel({
      userId: ME,
      shown: member(ME, 'Me'),
      commonSettingsUrl: 'https://settings.example'
    })

    await shown('Me')
    expect(screen.getByTestId('profile-edit-self').getAttribute('href')).toBe(
      'https://settings.example'
    )
  })

  it('offers no tile, no share, no block, no chats in common', async () => {
    renderPanel({ userId: ME, shown: member(ME, 'Me'), sharedGroup: true })

    const panel = await shown('Me')
    expect(
      within(panel).queryByRole('button', { name: 'info.video' })
    ).toBeNull()
    expect(
      within(panel).queryByRole('button', { name: 'info.search' })
    ).toBeNull()
    expect(within(panel).queryByTestId('share-contact')).toBeNull()
    expect(within(panel).queryByTestId('profile-ignore')).toBeNull()
    expect(within(panel).queryByTestId('shared-chats')).toBeNull()
  })
})

describe('Profile of the assistant of the user', () => {
  it('is marked verified by Twake once its device is verified', async () => {
    renderPanel({
      userId: BOT,
      shown: member(BOT, 'Assistant', { isBot: true }),
      myBot: true,
      botDevice: 'verified'
    })

    const panel = await shown('Assistant')
    expect(await within(panel).findByTestId('verified-by-twake')).toBeTruthy()
    expect(saidTimes(panel, 'profile.bot')).toBe(1)
    expect(saidTimes(panel, 'assistant.verifiedByTwake')).toBe(1)
    expect(
      within(panel).getByRole('heading', { name: 'Assistant' })
    ).toBeTruthy()
  })

  it('offers Message and Search, never Video', async () => {
    renderPanel({
      userId: BOT,
      shown: member(BOT, 'Assistant', { isBot: true }),
      myBot: true
    })

    const panel = await shown('Assistant')
    expect(
      await within(panel).findByRole('button', { name: 'info.message' })
    ).toBeTruthy()
    expect(
      within(panel).getByRole('button', { name: 'info.search' })
    ).toBeTruthy()
    expect(
      within(panel).queryByRole('button', { name: 'info.video' })
    ).toBeNull()
  })

  it.each([
    ['its owner did not sign its device', 'unsigned' as const],
    ['its device was never verified', 'untouched' as const]
  ])(
    'is not marked verified by Twake when %s, only as a bot',
    async (_case, botDevice) => {
      renderPanel({
        userId: BOT,
        shown: member(BOT, 'Assistant', { isBot: true }),
        myBot: true,
        botDevice
      })

      const panel = await shown('Assistant')
      await waitFor(() => {
        expect(saidTimes(panel, 'profile.bot')).toBe(1)
      })
      await act(() => new Promise(resolve => setTimeout(resolve, 50)))
      expect(within(panel).queryByTestId('verified-by-twake')).toBeNull()
      expect(saidTimes(panel, 'assistant.verifiedByTwake')).toBe(0)
    }
  )

  it('never marks another bot verified by Twake, whatever its device', async () => {
    renderPanel({
      userId: '@bot_other:localhost',
      shown: member('@bot_other:localhost', 'Helper', { isBot: true }),
      myBot: true,
      botDevice: 'verified'
    })

    const panel = await shown('Helper')
    await act(() => new Promise(resolve => setTimeout(resolve, 50)))
    expect(within(panel).queryByTestId('verified-by-twake')).toBeNull()
  })
})

function breaksAnywhere(element: HTMLElement): boolean {
  for (let at: HTMLElement | null = element; at; at = at.parentElement) {
    const style = getComputedStyle(at)
    const wrap = style.getPropertyValue('overflow-wrap')
    const wordWrap = style.getPropertyValue('word-wrap')
    const wordBreak = style.getPropertyValue('word-break')
    if (['anywhere', 'break-word'].includes(wrap)) return true
    if (wordWrap === 'break-word') return true
    if (['break-all', 'break-word'].includes(wordBreak)) return true
  }
  return false
}

describe('Profile: the address book', () => {
  async function contactRow(label: string): Promise<HTMLElement> {
    return within(screen.getByTestId('profile-panel')).findByRole('button', {
      name: label
    })
  }

  it('offers « Add to contacts » in the card, just above « Share contact »', async () => {
    renderPanel({
      directory: new InMemoryDirectory({ contacts: [bobContact()] })
    })

    await shown()
    const add = await contactRow('profile.addContact')
    expect(add.getAttribute('data-testid')).toBe('profile-contact')
    expect(add.nextElementSibling).toBe(screen.getByTestId('share-contact'))
  })

  it('offers no « Add to contacts » without an address book (no ToM)', async () => {
    renderPanel()

    const panel = await shown()
    await within(panel).findByTestId('share-contact')
    expect(within(panel).queryByTestId('profile-contact')).toBeNull()
    expect(screen.queryByText('profile.addContact')).toBeNull()
  })

  it('adds a person of the organisation, says so aloud, then offers to remove them', async () => {
    const directory = new InMemoryDirectory({ contacts: [bobContact()] })
    renderPanel({ directory })

    await shown()
    fireEvent.click(await contactRow('profile.addContact'))
    expect((await screen.findByTestId('contact-added')).textContent).toContain(
      'profile.contactAdded'
    )
    const book = await directory.fetchOwnContacts()
    expect(book.map(contact => contact.userId)).toEqual([BOB])
    const remove = await contactRow('profile.removeContact')
    expect(remove.nextElementSibling).toBe(screen.getByTestId('share-contact'))
  })

  it('keeps the name it adds within the length of a typed one', async () => {
    const directory = new InMemoryDirectory({ contacts: [bobContact()] })
    const long = 'B'.repeat(MAX_NAME_LENGTH + 20)
    renderPanel({ directory, shown: member(BOB, `  ${long}  `) })

    await shown('B')
    fireEvent.click(await contactRow('profile.addContact'))
    await screen.findByTestId('contact-added')
    const [saved] = await directory.fetchOwnContacts()
    expect(saved?.displayName).toBe(long.slice(0, MAX_NAME_LENGTH))
  })

  it('removes a person of the address book, without the « added » message', async () => {
    const directory = new InMemoryDirectory({
      contacts: [bobContact({ contactId: 'c1' })]
    })
    renderPanel({ directory })

    await shown()
    fireEvent.click(await contactRow('profile.removeContact'))
    await waitFor(async () => {
      expect(await directory.fetchOwnContacts()).toEqual([])
    })
    await contactRow('profile.addContact')
    expect(screen.queryByTestId('contact-added')).toBeNull()
  })

  it('a refused addition says so, and the message can be closed', async () => {
    class RefusingDirectory extends InMemoryDirectory {
      override saveContact(): ReturnType<InMemoryDirectory['saveContact']> {
        return Promise.resolve({ ok: false, error: 'request_failed' })
      }
    }
    renderPanel({
      directory: new RefusingDirectory({ contacts: [bobContact()] })
    })

    await shown()
    fireEvent.click(await contactRow('profile.addContact'))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('chat.actionFailed')
    expect(screen.queryByTestId('contact-added')).toBeNull()
    fireEvent.click(within(alert).getByRole('button'))
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull()
    })
  })
})

describe('Profile: the card and the picture', () => {
  it('offers « Verify » for a person this device can sign', async () => {
    renderPanel()

    const panel = await shown()
    expect(await within(panel).findByTestId('profile-verify')).toBeTruthy()
  })

  it('the enlarged picture closes on a press, back to the avatar', async () => {
    renderPanel({
      shown: member(BOB, 'Bob', { avatarUrl: 'mxc://server/bob' })
    })

    await shown()
    fireEvent.click(screen.getByRole('button', { name: 'info.photoLarge' }))
    fireEvent.click(
      await screen.findByRole('button', { name: 'info.photoSmall' })
    )
    expect(
      await screen.findByRole('button', { name: 'info.photoLarge' })
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'info.photoSmall' })).toBeNull()
  })
})

describe('Profile: the enlarged picture from the keyboard', () => {
  async function enlarge(): Promise<{
    avatar: HTMLElement
    photo: HTMLElement
  }> {
    renderPanel({
      shown: member(BOB, 'Bob', { avatarUrl: 'mxc://server/bob' })
    })
    await shown()
    const avatar = screen.getByRole('button', { name: 'info.photoLarge' })
    avatar.focus()
    fireEvent.click(avatar)
    const photo = await screen.findByRole('button', { name: 'info.photoSmall' })
    return { avatar, photo }
  }

  async function avatarBack(): Promise<HTMLElement> {
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'info.photoSmall' })
      ).toBeNull()
    })
    return screen.getByRole('button', { name: 'info.photoLarge' })
  }

  it('moves the focus into the picture once open', async () => {
    const { photo } = await enlarge()

    await waitFor(() => {
      const dialog = photo.closest('[role="dialog"]')
      const focused = document.activeElement
      expect(focused === photo || dialog?.contains(focused) === true).toBe(true)
    })
  })

  it('Escape closes it and gives the focus back to the avatar', async () => {
    await enlarge()

    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'Escape'
    })
    const avatar = await avatarBack()
    await waitFor(() => {
      expect(document.activeElement).toBe(avatar)
    })
  })

  it('a press closes it and gives the focus back to the avatar', async () => {
    const { photo } = await enlarge()

    fireEvent.click(photo)
    const avatar = await avatarBack()
    await waitFor(() => {
      expect(document.activeElement).toBe(avatar)
    })
  })
})

describe('the toast of a contact added from a profile', () => {
  async function wait(ms: number): Promise<void> {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(ms)
    })
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0)
    })
  }

  async function addBob(): Promise<void> {
    renderPanel({ directory: new InMemoryDirectory({}) })
    const item = await screen.findByTestId('profile-contact')
    jest.useFakeTimers()
    fireEvent.click(item)
    await wait(300)
  }

  afterEach(() => {
    jest.useRealTimers()
  })

  it('says the person was added to the contacts', async () => {
    await addBob()
    expect(screen.queryByText('profile.contactAdded')).not.toBe(null)
  })

  it('goes after the one duration of a toast without action', async () => {
    await addBob()
    await wait(3200)
    expect(screen.queryByText('profile.contactAdded')).not.toBe(null)
    await wait(1000)
    expect(screen.queryByText('profile.contactAdded')).toBe(null)
  })
})

describe('Contact info hero avatar', () => {
  it('is drawn at the size shared with the group info', async () => {
    renderProfile()
    await shown()

    const widths = Array.from(
      document.querySelectorAll<HTMLElement>('.MuiAvatar-root')
    ).map(el => px(getComputedStyle(el).width))
    expect(Math.max(...widths)).toBe(HERO_AVATAR_SIZE)
  })
})
