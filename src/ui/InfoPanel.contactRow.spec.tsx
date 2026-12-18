/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type Contact } from '@/domain/contact'
import { NO_PERMISSIONS, type RoomMemberDetail } from '@/domain/roomManagement'
import { aRoom } from '@/test/builders'
import { InMemoryBotProvisioning } from '@/test/fakes/InMemoryBotProvisioning'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { InfoPanel } from './InfoPanel'
import { ChatAppProvider } from './chatAppContext'

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useLocation: () => ({ pathname: '/', search: '', state: null })
}))
jest.mock('@/app/session', () => ({}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: object) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
    lang: 'en'
  })
}))

const ME = '@a:localhost'
const BOB = '@bob:localhost'
const BOT = '@bot_a:localhost'
const ADD = 'profile.addContact'
const REMOVE = 'profile.removeContact'

const member = (
  userId: string,
  name: string,
  isBot = false
): RoomMemberDetail => ({
  userId,
  name,
  avatarUrl: null,
  powerLevel: 0,
  role: 'member',
  isInvited: false,
  isBot,
  isReadOnly: false,
  isCreator: false,
  isOwner: false
})

const bobContact = (overrides: Partial<Contact> = {}): Contact => ({
  userId: BOB,
  displayName: 'Bob',
  firstName: null,
  lastName: null,
  avatarUrl: null,
  emails: [],
  phones: [],
  ...overrides
})

async function openInfo({
  directory,
  roomName,
  withAssistant = false
}: {
  directory?: InMemoryDirectory
  roomName?: string
  withAssistant?: boolean
}): Promise<HTMLElement> {
  const other = withAssistant
    ? member(BOT, 'Assistant', true)
    : member(BOB, 'Bob')
  const roomId = `!dm-${other.userId}`
  const name = roomName ?? other.name
  const hasName = roomName !== undefined
  const repository = new InMemoryChatRepository({
    rooms: [
      aRoom({
        id: roomId,
        name,
        hasName,
        kind: 'direct',
        directUserId: other.userId
      })
    ],
    infos: [
      {
        roomId,
        name,
        hasName,
        directUserId: other.userId,
        avatarUrl: null,
        memberCount: 2,
        description: null,
        shareAlias: null,
        notificationLevel: 'all'
      }
    ],
    messages: { [roomId]: [] }
  })
  const roomManagement = new InMemoryRoomManagement(ME)
  roomManagement.members.set(roomId, [member(ME, 'Me'), other])
  roomManagement.permissions.set(roomId, NO_PERMISSIONS)
  if (withAssistant) roomManagement.directWith.push(BOT)
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    ...(directory && { directory }),
    ...(withAssistant && {
      botProvisioning: new InMemoryBotProvisioning({
        userId: BOT,
        deviceId: 'BOTDEVICE',
        masterKey: 'master'
      })
    })
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  })
  renderWithTheme(
    <QueryClientProvider client={client}>
      <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
        {withToasts(<InfoPanel roomId={roomId} onClose={() => undefined} />)}
      </ChatAppProvider>
    </QueryClientProvider>
  )
  await screen.findByTestId('share-contact')
  await waitFor(() => {
    expect(client.isFetching()).toBe(0)
  })
  return screen.getByTestId('info-panel')
}

const row = (panel: HTMLElement, label: string): Promise<HTMLElement> =>
  within(panel).findByRole('button', { name: label })

class RefusingDirectory extends InMemoryDirectory {
  override saveContact(): ReturnType<InMemoryDirectory['saveContact']> {
    return Promise.resolve({ ok: false, error: 'request_failed' })
  }
  override deleteContact(): ReturnType<InMemoryDirectory['deleteContact']> {
    return Promise.resolve({ ok: false, error: 'request_failed' })
  }
}

beforeEach(() => {
  stubMediaBrowser()
})

describe('Contact info of a direct message: « Add to contacts »', () => {
  it('is a row just above « Share contact » for someone outside the book', async () => {
    const panel = await openInfo({ directory: new InMemoryDirectory({}) })

    const add = await row(panel, ADD)
    expect(add.getAttribute('data-testid')).toBe('profile-contact')
    expect(add.nextElementSibling).toBe(
      within(panel).getByTestId('share-contact')
    )
  })

  it('adds someone of the organisation, says so, then offers to remove them', async () => {
    const directory = new InMemoryDirectory({ contacts: [bobContact()] })
    const panel = await openInfo({ directory })

    fireEvent.click(await row(panel, ADD))
    expect((await screen.findByTestId('contact-added')).textContent).toContain(
      'profile.contactAdded {"name":"Bob"}'
    )
    expect(await directory.fetchOwnContacts()).toMatchObject([
      { userId: BOB, displayName: 'Bob' }
    ])
    const remove = await row(panel, REMOVE)
    expect(remove.nextElementSibling).toBe(
      within(panel).getByTestId('share-contact')
    )
    expect(within(panel).queryByRole('button', { name: ADD })).toBeNull()
  })

  it('removes a person of the book, without the « added » message', async () => {
    const directory = new InMemoryDirectory({
      contacts: [bobContact({ contactId: 'c1' })]
    })
    const panel = await openInfo({ directory })

    fireEvent.click(await row(panel, REMOVE))
    await row(panel, ADD)
    expect(await directory.fetchOwnContacts()).toEqual([])
    expect(screen.queryByTestId('contact-added')).toBeNull()
  })

  it.each([
    { change: 'addition', label: ADD, contacts: [] },
    {
      change: 'removal',
      label: REMOVE,
      contacts: [bobContact({ contactId: 'c1' })]
    }
  ])(
    'a refused $change is said in the panel, and can be closed',
    async ({ label, contacts }) => {
      const directory = new RefusingDirectory({ contacts })
      const panel = await openInfo({ directory })

      fireEvent.click(await row(panel, label))
      const alert = await within(panel).findByRole('alert')
      expect(alert.textContent).toContain('chat.actionFailed')
      expect(screen.queryByTestId('contact-added')).toBeNull()
      expect(await row(panel, label)).toBeTruthy()

      fireEvent.click(within(alert).getByRole('button'))
      await waitFor(() => {
        expect(within(panel).queryByRole('alert')).toBeNull()
      })
    }
  )

  it('is absent without an address book (no ToM)', async () => {
    const panel = await openInfo({})

    expect(within(panel).queryByTestId('profile-contact')).toBeNull()
    expect(within(panel).queryByRole('button', { name: ADD })).toBeNull()
  })

  it('is not offered in the room of the user with their assistant', async () => {
    const panel = await openInfo({
      directory: new InMemoryDirectory({}),
      withAssistant: true
    })

    await waitFor(() => {
      expect(within(panel).queryByTestId('profile-contact')).toBeNull()
    })
    expect(within(panel).queryByRole('button', { name: ADD })).toBeNull()
  })
})

describe('Contact info of a direct message: the name « Add to contacts » saves', () => {
  it('is the name of the person, not the one the direct room carries', async () => {
    const directory = new InMemoryDirectory({})
    const panel = await openInfo({ directory, roomName: 'Lunch plans' })
    expect(
      within(panel).getByRole('heading', { level: 2, name: 'Lunch plans' })
    ).toBeTruthy()

    fireEvent.click(await row(panel, ADD))
    await screen.findByTestId('contact-added')
    expect(await directory.fetchOwnContacts()).toMatchObject([
      { userId: BOB, displayName: 'Bob' }
    ])
  })

  it('is the Matrix name again for a contact the user had renamed, removed, then added back', async () => {
    const directory = new InMemoryDirectory({
      contacts: [bobContact({ contactId: 'c1', displayName: 'Bobby' })]
    })
    const panel = await openInfo({ directory })
    expect(
      within(panel).getByRole('heading', { level: 2, name: 'Bobby' })
    ).toBeTruthy()

    fireEvent.click(await row(panel, REMOVE))
    fireEvent.click(await row(panel, ADD))
    await screen.findByTestId('contact-added')
    expect(await directory.fetchOwnContacts()).toMatchObject([
      { userId: BOB, displayName: 'Bob' }
    ])
  })
})
