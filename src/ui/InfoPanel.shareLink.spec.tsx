/** @jest-environment jsdom */
// The share link of the info of a room: every room but a direct one shows a
// link that opens it in Chat, by its alias (not the one of the bridge of
// Twake Space, D162, D517), else by its id with the server to join through;
// an invite-only room says who may open it. The « … » menu copies that link.
import { fireEvent, screen } from '@testing-library/react'

import { type RoomInfo } from '@/domain/message'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'
import { withToasts } from '@/test/withToasts'

import { InfoPanel } from './InfoPanel'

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
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ROOM = '!opaque'
const writeText = jest.fn().mockResolvedValue(undefined)

function setup(
  overrides: Partial<RoomInfo> = {},
  kind: 'discussion' | 'direct' = 'discussion'
): void {
  stubMediaBrowser()
  Object.assign(navigator, { clipboard: { writeText } })
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, name: 'Team', kind })],
    infos: [
      {
        roomId: ROOM,
        name: 'Team',
        avatarUrl: null,
        memberCount: 3,
        description: null,
        shareAlias: null,
        shareVia: ['localhost'],
        notificationLevel: 'all',
        ...overrides
      }
    ],
    messages: { [ROOM]: [] }
  })
  repository.syncState = 'ready'
  renderInChatApp(
    withToasts(<InfoPanel roomId={ROOM} onClose={() => undefined} />),
    repository
  )
}

const panelShown = (): Promise<HTMLElement> =>
  screen.findByRole('heading', { name: 'Team' })

async function copyFromMenu(): Promise<void> {
  fireEvent.click(await screen.findByTestId('info-more'))
  fireEvent.click(await screen.findByTestId('share-room-link'))
  await screen.findByText('info.linkCopied')
}

afterEach(() => {
  writeText.mockClear()
})

it('a group without an alias shows a link by its id, through the own server', async () => {
  setup()

  expect((await screen.findByTestId('share-link')).textContent).toBe(
    `${window.location.origin}/rooms/!opaque?via=localhost`
  )
  expect(screen.queryByText('info.shareLinkInviteOnly')).toBeNull()
})

it('a group with an alias shows a link by its alias', async () => {
  setup({ shareAlias: '#team:localhost' })

  expect((await screen.findByTestId('share-link')).textContent).toBe(
    `${window.location.origin}/rooms/%23team%3Alocalhost`
  )
})

it('an invite-only group says only people invited can open its link', async () => {
  setup({ shareAlias: '#team:localhost', isInviteOnly: true })

  await screen.findByTestId('share-link')
  expect(screen.getByText('info.shareLinkInviteOnly')).toBeTruthy()
})

it('a direct message has no link to share', async () => {
  setup({ shareAlias: '#team:localhost' }, 'direct')

  await panelShown()
  await new Promise(resolve => setTimeout(resolve, 50))
  expect(screen.queryByTestId('share-link')).toBeNull()
})

it('the menu copies the link by id, through the own server, of a group without an alias', async () => {
  setup()
  await panelShown()

  await copyFromMenu()

  expect(writeText).toHaveBeenCalledWith(
    `${window.location.origin}/rooms/!opaque?via=localhost`
  )
})

it('the menu copies the link by alias of a group with one', async () => {
  setup({ shareAlias: '#team:localhost' })
  await panelShown()

  await copyFromMenu()

  expect(writeText).toHaveBeenCalledWith(
    `${window.location.origin}/rooms/%23team%3Alocalhost`
  )
})
