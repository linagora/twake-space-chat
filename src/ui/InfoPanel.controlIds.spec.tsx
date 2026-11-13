/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type RoomInfo } from '@/domain/message'
import {
  ADMIN_LEVEL,
  NO_PERMISSIONS,
  computeRole,
  type RoomMemberDetail
} from '@/domain/roomManagement'
import { aRoom } from '@/test/builders'
import { controlsWithoutOwnId, idsNamingPeople } from '@/test/controlIds'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'

import { InfoPanel } from './InfoPanel'
import { ChatAppProvider } from './chatAppContext'

/*
 * Need of 2026-11-09 (Clément): « every feature, button and action is
 * tracked ». Each control of the info of a group (its tiles, its tabs, the
 * rows of its members, its « Edit » view) has its own static test id, shared
 * by the repeated rows, and none names a person or the room.
 */

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useLocation: () => ({ pathname: '/', search: '', key: 'k' }),
  useParams: () => ({})
}))
jest.mock('@/app/session', () => ({}))
jest.mock('./MailCompose', () => ({ useComposeMail: () => () => undefined }))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: object) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
    lang: 'en'
  })
}))
jest.mock('./useMediaUrl', () => ({ useMediaUrl: () => null }))

// Lowercase letters only: an id built from them would pass as a static one
const ME = '@quillon:zorghs'
const PEER = '@vexmira:zorghs'
const ROOM = '!zorgid:zorghs'
const PRIVATE = ['quillon', 'vexmira', 'zorgid', 'zorghs', 'zorgroom']

const member = (userId: string, name: string, level = 0): RoomMemberDetail => ({
  userId,
  name,
  avatarUrl: null,
  powerLevel: level,
  role: computeRole(level),
  isInvited: false,
  isBot: false,
  isReadOnly: false,
  isCreator: false,
  isOwner: level === ADMIN_LEVEL
})

async function renderInfo(): Promise<void> {
  stubMediaBrowser()
  const info: RoomInfo = {
    roomId: ROOM,
    name: 'zorgroom',
    avatarUrl: null,
    memberCount: 2,
    description: 'about zorgroom',
    shareAlias: null,
    notificationLevel: 'all'
  }
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, name: 'zorgroom' })],
    infos: [info]
  })
  repository.syncState = 'ready'
  const rooms = new InMemoryRoomManagement(ME)
  rooms.members.set(ROOM, [
    member(ME, 'quillon', ADMIN_LEVEL),
    member(PEER, 'vexmira')
  ])
  // The owner: every control of the panel is offered
  rooms.permissions.set(ROOM, {
    ...NO_PERMISSIONS,
    canInvite: true,
    canRemove: true,
    canBan: true,
    canSetLevels: true,
    canRedact: true,
    canEditSettings: true,
    canEncrypt: true,
    canSetJoinRules: true,
    canMentionEveryone: true,
    ownPowerLevel: ADMIN_LEVEL
  })
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: rooms,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  })
  renderWithTheme(
    <QueryClientProvider client={client}>
      <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
        <InfoPanel roomId={ROOM} isSide onClose={() => undefined} />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  await screen.findByRole('heading', { name: /^zorgroom/ })
  await settle()
  await waitFor(() => {
    expect(client.isFetching()).toBe(0)
  })
}

const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0))
  })

/** Opens what a control shows: the layers MUI added to the page, if any. */
async function openBy(
  role: 'button' | 'tab',
  name: string
): Promise<Element[]> {
  const before = new Set(document.body.children)
  fireEvent.click(screen.getByRole(role, { name }))
  await settle()
  await settle()
  const added = [...document.body.children].filter(child => !before.has(child))
  return added
}

describe('the controls of the info of a group', () => {
  it('every control of the panel and its members tab has its own static test id', async () => {
    await renderInfo()

    // The panel is on screen, or the check below would prove nothing
    expect(screen.getByRole('tab', { name: 'info.membersTab' })).toBeTruthy()
    expect(controlsWithoutOwnId(document.body)).toEqual([])
  })

  it.each(['info.media', 'info.links', 'info.files'])(
    'every control of the tab « %s » has its own static test id',
    async tab => {
      await renderInfo()

      await openBy('tab', tab)

      expect(
        screen.getByRole('tab', { name: tab, selected: true })
      ).toBeTruthy()
      expect(controlsWithoutOwnId(document.body)).toEqual([])
    }
  )

  it('every item of the « More » tile has its own static test id', async () => {
    await renderInfo()

    const layers = await openBy('button', 'info.moreTile')

    expect(layers.length).toBeGreaterThan(0)
    expect(layers.flatMap(layer => controlsWithoutOwnId(layer))).toEqual([])
  })

  it('every control of the « Edit » view has its own static test id', async () => {
    await renderInfo()

    await openBy('button', 'info.edit')

    expect(screen.queryByRole('tab', { name: 'info.membersTab' })).toBeNull()
    expect(controlsWithoutOwnId(document.body)).toEqual([])
  })

  it('no test id of the panel names a person or the room', async () => {
    await renderInfo()

    expect(idsNamingPeople(document.body, PRIVATE)).toEqual([])
  })
})
