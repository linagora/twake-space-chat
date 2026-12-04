/** @jest-environment jsdom */
// The info of a direct message, « Contact info » (D188): the person part of
// the panel. Pinned as it is today, before the person part is shared with
// the profile of an author (one person card, Clément, 2026-11-09); the
// « today it is missing » specs are at the end.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type Contact } from '@/domain/contact'
import { type RoomInfo } from '@/domain/message'
import { NO_PERMISSIONS, type RoomMemberDetail } from '@/domain/roomManagement'
import { aRoom } from '@/test/builders'
import { InMemoryBotProvisioning } from '@/test/fakes/InMemoryBotProvisioning'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryPresence } from '@/test/fakes/InMemoryPresence'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'
import { saidTimes } from '@/test/saidTimes'

import { InfoPanel } from './InfoPanel'
import { ChatAppProvider } from './chatAppContext'

const mockNavigate = jest.fn()
const mockSetSearchParams = jest.fn<
  undefined,
  [(params: URLSearchParams) => URLSearchParams]
>()
jest.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  useSearchParams: () => [new URLSearchParams(), mockSetSearchParams]
}))
jest.mock('@/app/session', () => ({}))
const mockComposeMail = jest.fn()
jest.mock('./MailCompose', () => ({
  useComposeMail: () => mockComposeMail
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
jest.mock('./useMediaUrl', () => ({
  useMediaUrl: (mxcUrl: string | null) => (mxcUrl ? `blob:${mxcUrl}` : null)
}))
// What the panel holds besides the person: not looked at here
jest.mock('./SharedContent', () => ({ SharedContent: () => null }))
jest.mock('./RoomMembers', () => ({ RoomMembers: () => null }))
jest.mock('./PinnedMessages', () => ({ PinnedMessages: () => null }))
jest.mock('./PageSettings', () => ({ PageSettings: () => null }))
jest.mock('./SpaceChannels', () => ({ SpaceChannels: () => null }))
jest.mock('./JumpToDate', () => ({ JumpToDate: () => null }))
jest.mock('./RoomSearch', () => ({
  RoomSearch: () => <section aria-label="Search of the room" />
}))

const ME = '@a:localhost'
const BOB = '@bob:localhost'
const BOT = '@bot_a:localhost'
const DM = '!dm:localhost'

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
  /** The other person; Bob unless said. */
  other?: RoomMemberDetail
  roomId?: string
  avatarUrl?: string | null
  status?: string
  isOnline?: boolean
  /** ToM: the address book and what it knows of the person. */
  contacts?: readonly Contact[]
  canEncrypt?: boolean
  isEncrypted?: boolean
  /** The assistant of the user (D27). */
  myBot?: boolean
  /** This device verified the device of the assistant (D212). */
  isBotDeviceVerified?: boolean
  /** A group Bob is in too. */
  sharedGroup?: boolean
  isSide?: boolean
  /** Below 769 px: the pane shows alone (D220). */
  isPaneAlone?: boolean
}

interface Rendered {
  repository: InMemoryChatRepository
  rooms: InMemoryRoomManagement
  onClose: jest.Mock
}

function renderDirect(setup: Setup = {}): Rendered {
  const other = setup.other ?? member(BOB, 'Bob')
  const roomId = setup.roomId ?? DM
  const info: RoomInfo = {
    roomId,
    name: other.name,
    directUserId: other.userId,
    avatarUrl: setup.avatarUrl ?? null,
    memberCount: 2,
    description: null,
    shareAlias: null,
    notificationLevel: 'all'
  }
  const repository = new InMemoryChatRepository({
    rooms: [
      aRoom({
        id: roomId,
        name: other.name,
        kind: 'direct',
        isEncrypted: setup.isEncrypted ?? false
      }),
      ...(setup.sharedGroup
        ? [aRoom({ id: '!team:localhost', name: 'Team' })]
        : [])
    ],
    infos: [info]
  })
  const rooms = new InMemoryRoomManagement(ME)
  rooms.members.set(roomId, [member(ME, 'Me'), other])
  if (setup.sharedGroup) {
    rooms.members.set('!team:localhost', [
      member(ME, 'Me'),
      other,
      member('@carol:localhost', 'Carol')
    ])
  }
  rooms.permissions.set(roomId, {
    ...NO_PERMISSIONS,
    canEncrypt: setup.canEncrypt ?? false
  })
  if (setup.myBot) rooms.directWith.push(BOT)
  const presence = new InMemoryPresence()
  if (setup.status) presence.statuses.set(other.userId, setup.status)
  if (setup.isOnline) {
    presence.presences.set(other.userId, {
      isOnline: true,
      isAway: false,
      isDoNotDisturb: false,
      lastActiveAt: null
    })
  }
  const encryption = new InMemoryEncryption({ validKey: 'k' })
  // What opening the room of the assistant does (D98, D212)
  if (setup.isBotDeviceVerified) {
    void encryption.saveTrustedDevice(BOT, 'BOTDEVICE', 'master')
  }
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: rooms,
    encryption,
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    presence,
    // Video shows only where the deployment has calls (D855)
    calls: new InMemoryCalls(),
    callMedia: new InMemoryCallMedia(),
    ...(setup.contacts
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
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
        <InfoPanel
          roomId={roomId}
          isSide={setup.isSide ?? false}
          onClose={onClose}
        />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return { repository, rooms, onClose }
}

/** What a call of `setSearchParams` with an updater leaves in the address. */
function lastSearchParams(): URLSearchParams {
  const update = mockSetSearchParams.mock.calls.at(-1)?.[0]
  if (!update) throw new Error('setSearchParams was not called')
  return update(new URLSearchParams())
}

/** The panel once the room is there: its hero shows the name of the person. */
async function shown(name = 'Bob'): Promise<HTMLElement> {
  // Its badges, if any, follow the name inside the heading
  await screen.findByRole('heading', { name: new RegExp(`^${name}`) })
  return screen.getByTestId('info-panel')
}

/** A list (ul, ol, role list) holds list items only. */
function expectListsHoldItemsOnly(root: HTMLElement): void {
  for (const list of root.querySelectorAll('ul, ol, [role="list"]')) {
    for (const child of Array.from(list.children)) {
      const role = child.getAttribute('role')
      const isItem =
        role === 'listitem' ||
        role === 'menuitem' ||
        role === 'option' ||
        (role === null && child.tagName === 'LI')
      expect(`${child.tagName}[role=${String(role)}] ${String(isItem)}`).toBe(
        `${child.tagName}[role=${String(role)}] true`
      )
    }
  }
}

beforeEach(() => {
  stubMediaBrowser()
  mockNavigate.mockClear()
  mockSetSearchParams.mockClear()
  mockComposeMail.mockClear()
})

/** Every media query matches: the pane is shown alone, as on a phone. */
function onAPhone(): void {
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  })) as never
}

describe('Contact info of a direct message, as it is today', () => {
  it('is titled « Contact info », and the title takes the focus on open', async () => {
    renderDirect()

    const title = await screen.findByRole('heading', {
      level: 1,
      name: 'info.title.contact'
    })
    await waitFor(() => {
      expect(document.activeElement).toBe(title)
    })
  })

  it('shows the name of the person and whether they are online', async () => {
    renderDirect({ isOnline: true })

    const panel = await shown()
    expect(
      within(panel).getByRole('heading', { level: 2, name: 'Bob' })
    ).toBeTruthy()
    expect(await within(panel).findByText('profile.online')).toBeTruthy()
    // Two people: never a member count (D188)
    expect(within(panel).queryByText('info.members')).toBeNull()
  })

  it('a press on the picture shows it across the pane', async () => {
    renderDirect({ avatarUrl: 'mxc://server/bob' })

    await shown()
    fireEvent.click(screen.getByRole('button', { name: 'info.photoLarge' }))
    expect(
      await screen.findByRole('button', { name: 'info.photoSmall' })
    ).toBeTruthy()
  })

  it('beside the conversation, offers Video, Search and More, not Message', async () => {
    renderDirect()

    await shown()
    expect(screen.getByRole('button', { name: 'info.video' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'info.search' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'info.moreTile' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'info.message' })).toBeNull()
  })

  it('shown alone, on a phone, Message goes back to the conversation', async () => {
    onAPhone()
    const { onClose } = renderDirect()

    await shown()
    fireEvent.click(await screen.findByRole('button', { name: 'info.message' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('inside Twake Space, beside the frame, a cross closes it and Message is never there', async () => {
    onAPhone()
    renderDirect({ isSide: true })

    await shown()
    expect(screen.getByTestId('info-close')).toBeTruthy()
    expect(screen.queryByTestId('info-back')).toBeNull()
    expect(screen.queryByRole('button', { name: 'info.message' })).toBeNull()
  })

  it('Video asks the room for the screen before the call', async () => {
    renderDirect()

    await shown()
    fireEvent.click(screen.getByRole('button', { name: 'info.video' }))
    expect(lastSearchParams().get('call')).toBe('start')
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('Search turns the panel into the search of the room', async () => {
    renderDirect()

    await shown()
    fireEvent.click(screen.getByRole('button', { name: 'info.search' }))
    expect(
      await screen.findByRole('region', { name: 'Search of the room' })
    ).toBeTruthy()
  })

  it('More holds the menu of the room: notifications, date, link, e-mail, report', async () => {
    renderDirect({ contacts: [bobContact({ emails: ['bob@example.org'] })] })

    await shown()
    // The e-mail ToM knows is read with the person
    await waitFor(() => {
      fireEvent.click(screen.getByRole('button', { name: 'info.moreTile' }))
      expect(
        screen.getByRole('menuitem', { name: 'profile.sendEmail' })
      ).toBeTruthy()
    })
    const menu = screen.getByRole('menu')
    for (const level of ['all', 'mentions', 'none']) {
      expect(
        within(menu).getByRole('menuitemradio', {
          name: new RegExp(`info.levelChoice.${level}`)
        })
      ).toBeTruthy()
    }
    expect(
      within(menu).getByRole('menuitem', { name: 'info.jumpToDate' })
    ).toBeTruthy()
    expect(
      within(menu).getByRole('menuitem', { name: 'info.shareLink' })
    ).toBeTruthy()
    expect(
      within(menu).getByRole('menuitem', { name: 'info.report' })
    ).toBeTruthy()
    // Never the menu of a person: no mention, no address book here
    expect(
      within(menu).queryByRole('menuitem', { name: 'profile.mention' })
    ).toBeNull()
    expect(
      within(menu).queryByRole('menuitem', { name: 'profile.addContact' })
    ).toBeNull()

    fireEvent.click(
      within(menu).getByRole('menuitem', { name: 'profile.sendEmail' })
    )
    expect(mockComposeMail).toHaveBeenCalledWith('bob@example.org')
  })

  it('More offers no e-mail when ToM knows none', async () => {
    renderDirect()

    await shown()
    fireEvent.click(screen.getByRole('button', { name: 'info.moreTile' }))
    expect(screen.getByRole('menuitem', { name: 'info.report' })).toBeTruthy()
    expect(
      screen.queryByRole('menuitem', { name: 'profile.sendEmail' })
    ).toBeNull()
  })

  it('the card gives the Matrix id with its copy, then the e-mail and phone ToM knows', async () => {
    renderDirect({
      contacts: [bobContact({ emails: ['bob@example.org'], phones: ['+33 1'] })]
    })

    const panel = await shown()
    expect(within(panel).getByText(BOB)).toBeTruthy()
    expect(within(panel).getByTestId('copy-username')).toBeTruthy()
    expect(await within(panel).findByText('bob@example.org')).toBeTruthy()
    expect(within(panel).getByText('+33 1')).toBeTruthy()
    expect(within(panel).getByTestId('profile-email-send')).toBeTruthy()
  })

  it('shares the contact, and blocks the person after a confirmation, without leaving', async () => {
    const { repository, rooms } = renderDirect()

    const panel = await shown()
    expect(within(panel).getByTestId('share-contact')).toBeTruthy()
    fireEvent.click(within(panel).getByTestId('block-user'))
    const confirm = await screen.findByRole('dialog')
    fireEvent.click(
      within(confirm).getByRole('button', { name: 'profile.ignore' })
    )
    await waitFor(() => {
      expect(repository.ignoredUsers).toContain(BOB)
    })
    expect(rooms.left).toEqual([])
  })

  it('a failed block says so, and the message can be closed', async () => {
    const { repository } = renderDirect()
    repository.failSendingWith('request_failed')

    const panel = await shown()
    fireEvent.click(within(panel).getByTestId('block-user'))
    const confirm = await screen.findByRole('dialog')
    fireEvent.click(
      within(confirm).getByRole('button', { name: 'profile.ignore' })
    )
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('chat.actionFailed')
    fireEvent.click(within(alert).getByRole('button'))
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull()
    })
  })

  it('lists the chats in common with the person, as list items only', async () => {
    renderDirect({ sharedGroup: true })

    const panel = await shown()
    const shared = await within(panel).findByTestId('shared-chats')
    expect(within(shared).getByText('Team')).toBeTruthy()
    expectListsHoldItemsOnly(panel)
  })

  it('the owner turns encryption on for good, from the card', async () => {
    const { rooms } = renderDirect({ canEncrypt: true })

    await shown()
    fireEvent.click(
      await screen.findByRole('switch', { name: /create\.encrypted/ })
    )
    await waitFor(() => {
      expect(rooms.encryptedRooms).toContain(DM)
    })
  })

  it('without the right to encrypt, no switch', async () => {
    renderDirect()

    await shown()
    expect(screen.queryByTestId('info-encrypted')).toBeNull()
  })

  it('is neither left nor deleted from here (D225)', async () => {
    renderDirect()

    const panel = await shown()
    expect(within(panel).queryByTestId('leave-room')).toBeNull()
    expect(within(panel).queryByTestId('delete-chat')).toBeNull()
  })

  it('has the tabs Media, Links and Files, no Members (D161)', async () => {
    renderDirect()

    await shown()
    const names = screen.getAllByRole('tab').map(tab => tab.textContent)
    expect(names).toEqual(['info.media', 'info.links', 'info.files'])
  })

  it('offers « Edit » for a person ToM can keep in the address book', async () => {
    renderDirect({ contacts: [bobContact()] })

    await shown()
    expect(await screen.findByTestId('info-edit')).toBeTruthy()
  })

  it('without ToM, no « Edit »', async () => {
    renderDirect()

    await shown()
    expect(screen.queryByTestId('info-edit')).toBeNull()
  })

  it('with the assistant, no Video, and its picture is the assistant icon', async () => {
    renderDirect({
      myBot: true,
      roomId: `!dm-${BOT}`,
      other: member(BOT, 'Assistant', { isBot: true }),
      avatarUrl: 'mxc://server/bot'
    })

    await shown('Assistant')
    // The room is known as the assistant's once ToM answered
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'info.video' })).toBeNull()
    })
    expect(screen.queryByRole('button', { name: 'info.photoLarge' })).toBeNull()
    expect(screen.getByRole('button', { name: 'info.search' })).toBeTruthy()
  })
})

// One person card everywhere (Clément, 2026-11-09): the person part of the
// Contact info is the one of the author profile, with its status and badges
describe('Contact info of a direct message, as the profile of a person', () => {
  it('shows the status the person wrote', async () => {
    renderDirect({ status: 'On holiday' })

    const panel = await shown()
    expect(await within(panel).findByText('On holiday')).toBeTruthy()
  })

  it('shows the status with the presence, as the profile of an author does', async () => {
    renderDirect({ status: 'On holiday', isOnline: true })

    await shown()
    expect((await screen.findByTestId('profile-status')).textContent).toBe(
      'On holiday'
    )
    expect((await screen.findByTestId('profile-presence')).textContent).toBe(
      'profile.online'
    )
  })

  it('marks a bot as a bot', async () => {
    renderDirect({
      other: member('@bot_other:localhost', 'Helper', { isBot: true })
    })

    const panel = await shown('Helper')
    await waitFor(() => {
      expect(saidTimes(panel, 'profile.bot')).toBe(1)
    })
    // Said beside the name, never as a part of it (audit, 2026-11-09)
    expect(
      within(panel).getByRole('heading', { level: 2, name: 'Helper' })
    ).toBeTruthy()
  })

  // Issue #1448: the badge follows the encryption, not the user id
  it('does not mark the assistant verified by Twake while its device is not verified', async () => {
    renderDirect({
      myBot: true,
      roomId: `!dm-${BOT}`,
      other: member(BOT, 'Assistant', { isBot: true })
    })

    const panel = await shown('Assistant')
    await waitFor(() => {
      expect(saidTimes(panel, 'profile.bot')).toBe(1)
    })
    await act(() => new Promise(resolve => setTimeout(resolve, 50)))
    expect(within(panel).queryByTestId('verified-by-twake')).toBeNull()
  })

  it('marks the assistant of the user as verified by Twake once its device is verified', async () => {
    renderDirect({
      myBot: true,
      isBotDeviceVerified: true,
      roomId: `!dm-${BOT}`,
      other: member(BOT, 'Assistant', { isBot: true })
    })

    const panel = await shown('Assistant')
    expect(await within(panel).findByTestId('verified-by-twake')).toBeTruthy()
    expect(saidTimes(panel, 'assistant.verifiedByTwake')).toBe(1)
    expect(
      within(panel).getByRole('heading', { level: 2, name: 'Assistant' })
    ).toBeTruthy()
  })

  // Test-id contract (decided): the person part answers to `profile-*`
  it('its person tiles and its e-mail answer to the profile-* ids', async () => {
    onAPhone()
    renderDirect({ contacts: [bobContact({ emails: ['bob@example.org'] })] })

    await shown()
    for (const id of [
      'profile-message',
      'profile-video',
      'profile-search',
      'profile-more'
    ]) {
      expect(await screen.findByTestId(id)).toBeTruthy()
    }
    for (const id of ['info-message', 'info-video', 'info-search', 'info-more'])
      expect(screen.queryByTestId(id)).toBeNull()
    await waitFor(() => {
      fireEvent.click(screen.getByTestId('profile-more'))
      expect(screen.getByTestId('profile-email')).toBeTruthy()
    })
    expect(screen.queryByTestId('info-email')).toBeNull()
  })
})

// One panel (Clément, 2026-11-09): the person part of the Contact info is
// the one of the profile, and so are these
describe('Contact info of a direct message: the shared card', () => {
  it('offers no « Verify » in the card, as before', async () => {
    renderDirect()

    const panel = await shown()
    await within(panel).findByTestId('share-contact')
    expect(within(panel).queryByTestId('profile-verify')).toBeNull()
  })

  it('the enlarged picture shows the name only, as the profile, and closes on a press', async () => {
    renderDirect({ avatarUrl: 'mxc://server/bob', isOnline: true })

    const panel = await shown()
    await within(panel).findByText('profile.online')
    fireEvent.click(screen.getByRole('button', { name: 'info.photoLarge' }))
    const photo = await screen.findByRole('button', { name: 'info.photoSmall' })
    expect(within(panel).getByRole('heading', { name: 'Bob' })).toBeTruthy()
    expect(within(panel).queryByText('profile.online')).toBeNull()

    fireEvent.click(photo)
    expect(
      await screen.findByRole('button', { name: 'info.photoLarge' })
    ).toBeTruthy()
  })

  it('draws the assistant with its icon by who the person is, whatever the room', async () => {
    renderDirect({
      myBot: true,
      // Not the room ToM gives for the assistant
      roomId: '!elsewhere:localhost',
      other: member(BOT, 'Assistant', { isBot: true }),
      avatarUrl: 'mxc://server/bot'
    })

    await shown('Assistant')
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'info.photoLarge' })
      ).toBeNull()
    })
    expect(
      document.querySelector('img[src="blob:mxc://server/bot"]')
    ).toBeNull()
  })
})
