/** @jest-environment jsdom */
// The access line of the info of a room: under « N members », every member
// reads who may join (asked by Clément, 2026-11-17): « un membre modérateur ou
// en lecture seule doit pouvoir voir le statut de privacy d'une room, sous
// "6 membres" ». Not only the one who may change it (« Who can join », Edit).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type SupportedLanguage } from '@/app/languages'
import { type RoomInfo } from '@/domain/message'
import { type RoomAccess, NO_PERMISSIONS } from '@/domain/roomManagement'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'

import { InfoPanel } from './InfoPanel'
import { ChatAppProvider } from './chatAppContext'

jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/', search: '', state: null, key: 'k' }),
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useMatch: () => null,
  useParams: () => ({}),
  useNavigationType: () => 'POP',
  NavigationType: { Replace: 'REPLACE', Pop: 'POP', Push: 'PUSH' }
}))
jest.mock('@/app/session', () => ({}))
jest.mock('./SharedContent', () => ({ SharedContent: () => null }))
jest.mock('./RoomMembers', () => ({ RoomMembers: () => null }))
jest.mock('./PinnedMessages', () => ({ PinnedMessages: () => null }))
jest.mock('./PageSettings', () => ({ PageSettings: () => null }))
jest.mock('./SpaceChannels', () => ({ SpaceChannels: () => null }))
jest.mock('./JumpToDate', () => ({ JumpToDate: () => null }))
jest.mock('./RoomSearch', () => ({ RoomSearch: () => null }))

const ME = '@me:test'
const ROOM = '!room:test'

const info: RoomInfo = {
  roomId: ROOM,
  name: 'Announcements',
  avatarUrl: null,
  memberCount: 6,
  description: null,
  shareAlias: null,
  notificationLevel: 'all'
}

function setup({
  access,
  canSetJoinRules = false,
  isDirect = false,
  isSpace = false,
  lang = 'en',
  readAccess
}: {
  access: RoomAccess['joinRule']
  /** The right to change the rule: the line is read without it */
  canSetJoinRules?: boolean
  isDirect?: boolean
  isSpace?: boolean
  lang?: SupportedLanguage
  /** Replaces the read of the access (never answers, fails…) */
  readAccess?: () => Promise<RoomAccess>
}): void {
  stubMediaBrowser()
  const repository = new InMemoryChatRepository({
    rooms: [
      aRoom({
        id: ROOM,
        name: 'Announcements',
        kind: isDirect ? 'direct' : 'discussion',
        isSpace
      })
    ],
    infos: [info],
    messages: { [ROOM]: [] }
  })
  repository.syncState = 'ready'
  const roomManagement = new InMemoryRoomManagement(ME)
  roomManagement.permissions.set(ROOM, { ...NO_PERMISSIONS, canSetJoinRules })
  roomManagement.access.set(ROOM, { joinRule: access, isListed: false })
  if (readAccess) roomManagement.fetchRoomAccess = readAccess
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  renderWithTheme(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <I18nProvider lang={lang}>
        <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
          <InfoPanel roomId={ROOM} onClose={() => undefined} />
        </ChatAppProvider>
      </I18nProvider>
    </QueryClientProvider>
  )
}

const hero = (): HTMLElement => screen.getByTestId('detail-hero')
/** The panel is drawn once the room and its rights are read. */
const panelShown = (): Promise<HTMLElement> =>
  screen.findByRole('heading', { name: 'Announcements' })
const settle = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 50))

describe('InfoPanel access line, read by every member', () => {
  it.each([
    ['invite', 'Private · Invite only'],
    ['knock', 'Private · On request'],
    ['public', 'Public'],
    ['other', 'Space members']
  ] as const)(
    'says « %s » as « %s » to a member who may not change it',
    async (rule, text) => {
      setup({ access: rule, canSetJoinRules: false })

      await panelShown()
      expect(await within(hero()).findByText(text)).toBeTruthy()
    }
  )

  it('shows it right under the member count', async () => {
    setup({ access: 'invite' })

    await panelShown()
    const line = await within(hero()).findByText('Private · Invite only')
    const count = within(hero()).getByText('6 members')
    expect(
      count.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it('is shown to the one who may change it too', async () => {
    setup({ access: 'knock', canSetJoinRules: true })

    await panelShown()
    expect(await within(hero()).findByText('Private · On request')).toBeTruthy()
  })

  it('reads in the language of the user', async () => {
    setup({ access: 'knock', lang: 'fr' })

    expect(await screen.findByText('Privé · Sur demande')).toBeTruthy()
  })

  it('is not shown in a direct message', async () => {
    setup({ access: 'invite', isDirect: true })

    await screen.findByTestId('info-panel')
    await settle()
    expect(screen.queryByText(/Private ·/)).toBeNull()
    expect(screen.queryByText('Public')).toBeNull()
  })

  it('is not shown for a Space: its card already says Public or Private space', async () => {
    setup({ access: 'invite', isSpace: true })

    await panelShown()
    await settle()
    expect(screen.queryByTestId('info-access-line')).toBeNull()
    expect(screen.queryByText(/Private ·/)).toBeNull()
  })

  it('shows nothing while the access is not read yet', async () => {
    setup({ access: 'invite', readAccess: () => new Promise(() => undefined) })

    await panelShown()
    await settle()
    expect(screen.queryByText(/Private ·/)).toBeNull()
  })

  it('shows nothing, and no error, when the access cannot be read', async () => {
    setup({
      access: 'invite',
      readAccess: () => Promise.reject(new Error('M_FORBIDDEN'))
    })

    await panelShown()
    await waitFor(() => {
      expect(screen.getByText('6 members')).toBeTruthy()
    })
    await settle()
    expect(screen.queryByText(/Private ·/)).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
