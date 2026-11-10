/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type RoomInfo } from '@/domain/message'
import {
  ADMIN_LEVEL,
  NO_PERMISSIONS,
  computeRole,
  type RoomMemberDetail
} from '@/domain/roomManagement'
import { aMessage, aRoom } from '@/test/builders'
import { controlsWithoutOwnId, idsNamingPeople } from '@/test/controlIds'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { ChatPane } from './ChatPane'
import { ChatAppProvider } from './chatAppContext'

/*
 * Need of 2026-11-09 (Clément): « every feature, button and action is
 * tracked ». Each control of a room (header and its « … » menu, timeline with
 * a message of the user and one of another, the row shown on hover, the « … »
 * menu of a message, the composer and its menus) has its own static test id,
 * shared by the repeated rows, and none names a person or a room.
 */

jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/', search: '', state: null, key: 'k' }),
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useMatch: () => null,
  useParams: () => ({}),
  useNavigationType: () => 'POP',
  NavigationType: { Replace: 'REPLACE', Pop: 'POP', Push: 'PUSH' }
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: object) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
    lang: 'en'
  })
}))

// Lowercase letters only: an id built from them would pass as a static one
const ME = '@quillon:zorghs'
const PEER = '@vexmira:zorghs'
const ROOM = '!zorgid:zorghs'
const PRIVATE = ['quillon', 'vexmira', 'zorgid', 'zorghs', 'zorgroom']

const member = (userId: string, name: string): RoomMemberDetail => ({
  userId,
  name,
  avatarUrl: null,
  powerLevel: 0,
  role: computeRole(0),
  isInvited: false,
  isBot: false,
  isReadOnly: false,
  isCreator: false
})

const INFO: RoomInfo = {
  roomId: ROOM,
  name: 'zorgroom',
  avatarUrl: null,
  memberCount: 2,
  description: null,
  shareAlias: null,
  notificationLevel: 'all'
}

/** A desktop: MUI reads the breakpoints through matchMedia. */
function atDesktop(): void {
  window.matchMedia = jest.fn().mockImplementation((query: string) => {
    const min = /min-width:\s*([\d.]+)px/.exec(query)
    const max = /max-width:\s*([\d.]+)px/.exec(query)
    return {
      matches:
        (!min || 1280 >= Number(min[1])) && (!max || 1280 <= Number(max[1])),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined
    }
  })
}

async function renderRoom(): Promise<void> {
  stubMediaBrowser()
  atDesktop()
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, name: 'zorgroom' })],
    infos: [INFO],
    messages: {
      [ROOM]: [
        aMessage({
          id: '$1',
          senderId: PEER,
          senderName: 'vexmira',
          text: 'hello from vexmira',
          sentAt: 1000
        }),
        aMessage({
          id: '$2',
          senderId: ME,
          senderName: 'quillon',
          text: 'hello from quillon',
          sentAt: 2000,
          isOwn: true
        })
      ]
    }
  })
  repository.syncState = 'ready'
  const roomManagement = new InMemoryRoomManagement(ME)
  roomManagement.permissions.set(ROOM, {
    ...NO_PERMISSIONS,
    canInvite: true,
    ownPowerLevel: ADMIN_LEVEL
  })
  roomManagement.members.set(ROOM, [
    member(ME, 'quillon'),
    member(PEER, 'vexmira')
  ])
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement,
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
        <I18nProvider lang="en">
          {withToasts(
            <ChatPane
              roomId={ROOM}
              isInfoOpen={false}
              onToggleInfo={() => undefined}
              onSearch={() => undefined}
              onOpenThread={() => undefined}
              onOpenProfile={() => undefined}
              mentionInsertion={null}
              focusEventId={null}
              isListFolded={false}
              onToggleList={() => undefined}
              isEmbedded={false}
            />
          )}
        </I18nProvider>
      </ChatAppProvider>
    </QueryClientProvider>
  )
  await screen.findByRole('heading', { level: 1, name: 'zorgroom' })
  await screen.findByText('hello from vexmira')
  await waitFor(() => {
    expect(client.isFetching()).toBe(0)
  })
}

const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0))
  })

/**
 * Opens a menu or picker by its button: the layers MUI added to the page,
 * where what it shows is drawn.
 */
async function openBy(name: string): Promise<Element[]> {
  const before = new Set(document.body.children)
  const [button] = screen.getAllByRole('button', { name })
  if (!button) throw new Error(`no button ${name}`)
  fireEvent.click(button)
  await settle()
  await settle()
  return [...document.body.children].filter(child => !before.has(child))
}

describe('the controls of a room', () => {
  it('every control of the header, the timeline and the composer has its own static test id', async () => {
    await renderRoom()

    // The room is on screen, or the check below would prove nothing
    expect(screen.getByRole('button', { name: 'info.more' })).toBeTruthy()
    expect(controlsWithoutOwnId(document.body)).toEqual([])
  })

  it('every item of the « … » menu of the header has its own static test id', async () => {
    await renderRoom()

    const layers = await openBy('info.more')

    expect(layers.length).toBeGreaterThan(0)
    expect(screen.getAllByRole('menuitem').length).toBeGreaterThan(0)
    expect(layers.flatMap(layer => controlsWithoutOwnId(layer))).toEqual([])
  })

  it('every item of the « … » menu of a message has its own static test id', async () => {
    await renderRoom()

    const layers = await openBy('chat.actions')

    expect(layers.length).toBeGreaterThan(0)
    expect(screen.getAllByRole('menuitem').length).toBeGreaterThan(0)
    expect(layers.flatMap(layer => controlsWithoutOwnId(layer))).toEqual([])
  })

  it('every control of the emoji picker of the composer has its own static test id', async () => {
    await renderRoom()

    const layers = await openBy('emoji.insert')

    expect(
      layers.flatMap(layer => [...layer.querySelectorAll('button')]).length
    ).toBeGreaterThan(0)
    expect(layers.flatMap(layer => controlsWithoutOwnId(layer))).toEqual([])
  })

  it('every control of the reaction picker of a message has its own static test id', async () => {
    await renderRoom()

    const layers = await openBy('chat.moreReactions')

    expect(
      layers.flatMap(layer => [...layer.querySelectorAll('button')]).length
    ).toBeGreaterThan(0)
    expect(layers.flatMap(layer => controlsWithoutOwnId(layer))).toEqual([])
  })

  it('no test id of the room, its menus or its messages names a person or the room', async () => {
    await renderRoom()
    const found = new Set(idsNamingPeople(document.body, PRIVATE))
    await openBy('info.more')
    idsNamingPeople(document.body, PRIVATE).forEach(id => found.add(id))
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'Escape'
    })
    await settle()
    await openBy('chat.actions')
    idsNamingPeople(document.body, PRIVATE).forEach(id => found.add(id))

    expect([...found]).toEqual([])
  })
})
