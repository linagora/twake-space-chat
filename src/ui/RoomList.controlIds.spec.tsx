/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { aRoom } from '@/test/builders'
import { controlsWithoutOwnId, idsNamingPeople } from '@/test/controlIds'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomList } from './RoomList'
import { ChatAppProvider } from './chatAppContext'

/*
 * Need of 2026-11-09 (Clément): « every feature, button and action is
 * tracked ». Each control of the room list (its header, its filters and
 * folder chips, its rows, the menu of a row) has its own static test id,
 * shared by the repeated rows, and none names a person or a room.
 */

jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/', search: '', state: null, key: 'k' }),
  useMatch: () => null,
  useNavigate: () => () => undefined,
  useParams: () => ({}),
  useSearchParams: () => [new URLSearchParams(), () => undefined]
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
const PRIVATE = [
  'quillon',
  'vexmira',
  'zorgid',
  'zorghs',
  'zorgroom',
  'zorgdm',
  'zorgfolder'
]

async function renderList(): Promise<void> {
  stubMediaBrowser()
  // What jsdom lacks of the User Timing the list measures itself with
  Object.assign(performance, {
    getEntriesByName: () => [],
    mark: () => undefined,
    measure: () => undefined,
    clearMarks: () => undefined
  })
  const repository = new InMemoryChatRepository({
    rooms: [
      aRoom({ id: '!zorgid:zorghs', name: 'zorgroom' }),
      aRoom({
        id: '!zorgdm:zorghs',
        name: 'vexmira',
        kind: 'direct',
        directUserId: '@vexmira:zorghs'
      })
    ]
  })
  repository.syncState = 'ready'
  // A folder of the user: its chip shows among the filters
  repository.folderList = [{ name: 'zorgfolder', include: [], exclude: [] }]
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(ME),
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
      <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
        <I18nProvider lang="en">
          <RoomList />
        </I18nProvider>
      </ChatAppProvider>
    </QueryClientProvider>
  )
  await screen.findAllByTestId('room-row')
  await settle()
}

const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0))
  })

describe('the controls of the room list', () => {
  it('every control of the list, its filters and its rows has its own static test id', async () => {
    await renderList()

    // The rows and the folder are on screen, or the check below would prove nothing
    expect(screen.getAllByTestId('room-row')).toHaveLength(2)
    expect(screen.getByText('zorgfolder')).toBeTruthy()
    expect(controlsWithoutOwnId(document.body)).toEqual([])
  })

  it('every item of the menu of a row has its own static test id', async () => {
    await renderList()
    const [row] = screen.getAllByTestId('room-row')
    if (!row) throw new Error('no row')

    const before = new Set(document.body.children)
    fireEvent.contextMenu(row)
    await settle()
    await settle()
    const added = [...document.body.children].filter(
      child => !before.has(child)
    )

    expect(added.length).toBeGreaterThan(0)
    expect(screen.getAllByRole('menuitem').length).toBeGreaterThan(0)
    expect(added.flatMap(layer => controlsWithoutOwnId(layer))).toEqual([])
  })

  it('no test id of the list names a person or a room', async () => {
    await renderList()

    expect(idsNamingPeople(document.body, PRIVATE)).toEqual([])
  })
})
