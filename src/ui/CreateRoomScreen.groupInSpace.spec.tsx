/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { NO_PERMISSIONS } from '@/domain/roomManagement'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { renderInChatApp } from '@/test/renderInChatApp'

import { CreateRoomView } from './CreateRoomScreen'

// Need of 2026-11-28 (Clément, after a ui-auditor run): the item of the menu
// of a space row reads « New group », the space being the context; the group
// creation it opens (`?parent=<space>`) names the space in its title instead:
// « New group in <space> » / « Nouveau groupe dans <space> », on one line,
// the way the hub of a space reads « Create in <space> » (D822). A space not
// known yet keeps the plain title, as the hub does.

jest.mock('./AppFrame', () => ({ FramedShell: () => null }))
jest.mock('./RoomList', () => ({ RoomList: () => null }))
jest.mock('./SecurityBanner', () => ({ SecurityBanner: () => null }))

let mockSearch = ''
jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/new/group', key: 'default' }),
  useSearchParams: () => [new URLSearchParams(mockSearch)],
  useParams: () => ({})
}))

const ALPHA = '!alpha:localhost'
const LONG = '!long:localhost'
const LONG_NAME =
  'The space of the yearly meeting of every team of the company in Lyon and Paris, 2026 edition'

function render(
  search: string,
  lang: 'en' | 'fr' = 'en',
  /** How long the homeserver takes to say what each space allows. */
  permissionsDelayMs = 0
): void {
  mockSearch = search
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  })) as never
  const management = new InMemoryRoomManagement()
  for (const id of [ALPHA, LONG]) {
    management.permissions.set(id, { ...NO_PERMISSIONS, canAddChildren: true })
  }
  if (permissionsDelayMs > 0) {
    const answer = management.fetchPermissions.bind(management)
    management.fetchPermissions = roomId =>
      new Promise(resolve => setTimeout(resolve, permissionsDelayMs)).then(() =>
        answer(roomId)
      )
  }
  renderInChatApp(
    <I18nProvider lang={lang}>
      <CreateRoomView kind="group" />
    </I18nProvider>,
    new InMemoryChatRepository({
      rooms: [
        aRoom({ id: ALPHA, name: 'Alpha', isSpace: true }),
        aRoom({ id: LONG, name: LONG_NAME, isSpace: true })
      ],
      messages: {}
    }),
    management
  )
}

afterEach(() => {
  jest.useRealTimers()
})

describe('the title of the group creation opened in a space', () => {
  it('reads « New group in <space> » when opened with that space as parent', async () => {
    render(`parent=${encodeURIComponent(ALPHA)}`)

    expect(
      await screen.findByRole('heading', { name: 'New group in Alpha' })
    ).toBeTruthy()
  })

  // CI of v0.23.0 and v0.23.1 (2026-11-29): on a starved runner the spaces
  // came after the 1 s findBy waits by default, and the title was read
  // before it named the space. A slow homeserver is the same wait: the title
  // still names the space once it answers. Fake clock: no real 1.5 s spent.
  it('names the space once a slow homeserver says what it allows', async () => {
    jest.useFakeTimers()
    render(`parent=${encodeURIComponent(ALPHA)}`, 'en', 1500)

    expect(
      await screen.findByRole('heading', { name: 'New group in Alpha' })
    ).toBeTruthy()
  })

  it('reads « Nouveau groupe dans <space> » in French', async () => {
    render(`parent=${encodeURIComponent(ALPHA)}`, 'fr')

    expect(
      await screen.findByRole('heading', { name: 'Nouveau groupe dans Alpha' })
    ).toBeTruthy()
  })

  it('keeps the full name of a long space in the title, for screen readers', async () => {
    render(`parent=${encodeURIComponent(LONG)}`)

    expect(
      await screen.findByRole('heading', { name: `New group in ${LONG_NAME}` })
    ).toBeTruthy()
  })

  it('keeps the plain title for a space not known yet', async () => {
    render(`parent=${encodeURIComponent('!unknown:localhost')}`)

    expect(
      await screen.findByRole('heading', { name: 'Create a group' })
    ).toBeTruthy()
    expect(screen.queryByRole('heading', { name: /New group in/ })).toBeNull()
  })
})
