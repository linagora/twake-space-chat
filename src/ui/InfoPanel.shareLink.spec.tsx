/** @jest-environment jsdom */
// The share link of the info of a room: every room but a direct one shows a
// link that opens it in Chat, by its alias (not the one of the bridge of
// Twake Space, D162, D517), else by its id with the server to join through;
// an invite-only room says who may open it. The « … » menu copies that link.
import { fireEvent, screen } from '@testing-library/react'

import { type RoomInfo } from '@/domain/message'
import { type Room } from '@/domain/room'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { entranceOf } from '@/test/motion'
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
const PAGES = 'https://pages.test'
const writeText = jest.fn().mockResolvedValue(undefined)

function setup(
  overrides: Partial<RoomInfo> = {},
  kind: 'discussion' | 'direct' = 'discussion',
  room: Partial<Room> = {}
): void {
  stubMediaBrowser()
  Object.assign(navigator, { clipboard: { writeText } })
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, name: 'Team', kind, ...room })],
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
    repository,
    undefined,
    { publicPagesUrl: PAGES }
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

// Clément, 2026-12-02 (D864): the link is on one line cut by an ellipsis, its
// whole address kept as text and as title; the invite-only note is told apart
const isOneLine = (el: HTMLElement): boolean => {
  const style = window.getComputedStyle(el)
  return (
    style.whiteSpace === 'nowrap' &&
    style.overflow === 'hidden' &&
    style.textOverflow === 'ellipsis'
  )
}

const LINK = `${window.location.origin}/rooms/!opaque?via=localhost`
const publicRoom = {
  hasPublicPage: true,
  isWorldReadable: true,
  isOpenToAll: true
}

it('the share link is on one line, cut by an ellipsis', async () => {
  setup()

  expect(isOneLine(await screen.findByTestId('share-link'))).toBe(true)
})

it('the share link keeps the whole address as text and shows it on hover', async () => {
  setup()

  const link = await screen.findByTestId('share-link')
  expect(link.textContent).toBe(LINK)
  expect(link.getAttribute('title')).toBe(LINK)
})

it('the public link is on one line, with the whole address on hover', async () => {
  setup({}, 'discussion', publicRoom)

  const link = await screen.findByTestId('page-link')
  expect(isOneLine(link)).toBe(true)
  expect(link.textContent).toMatch(/^https:\/\/pages\.test\/b\//)
  expect(link.getAttribute('title')).toBe(link.textContent)
})

it('the copy button of the share link copies the whole address', async () => {
  setup()

  fireEvent.click(await screen.findByTestId('link-copy-button'))

  await screen.findByTestId('link-copied')
  expect(writeText).toHaveBeenCalledWith(LINK)
})

// D34: the icon arrives when it changes to « copied », never when the panel
// opens (what is drawn with its room does not move)
it('the copy icon does not animate when the panel opens', async () => {
  setup()

  expect(entranceOf(await screen.findByTestId('link-copy'))).toBeNull()
})

it('the copied tick arrives, in 150 ms, once the link is copied', async () => {
  setup()

  fireEvent.click(await screen.findByTestId('link-copy-button'))

  expect(entranceOf(await screen.findByTestId('link-copied'))?.ms).toBe(150)
})

it('the public link icon does not animate when the panel opens', async () => {
  setup({}, 'discussion', publicRoom)

  expect(entranceOf(await screen.findByTestId('page-link-copy'))).toBeNull()
})

it('the copy button of the public link copies the whole address', async () => {
  setup({}, 'discussion', publicRoom)

  const shown = (await screen.findByTestId('page-link')).textContent
  fireEvent.click(screen.getByTestId('page-link-copy-button'))

  await screen.findByTestId('page-link-copied')
  expect(writeText).toHaveBeenCalledWith(shown)
})

it('the invite-only note stays under the link, outside it, with a decorative lock', async () => {
  setup({ isInviteOnly: true })

  const link = await screen.findByTestId('share-link')
  const note = screen.getByTestId('share-link-invite-only')
  expect(link.contains(note)).toBe(false)
  expect(note.textContent).toBe('info.shareLinkInviteOnly')
  // The link comes first, the note follows it
  expect(
    link.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy()
  const lock = note.querySelector('svg')
  expect(lock).not.toBeNull()
  expect(lock?.closest('[aria-hidden="true"]')).not.toBeNull()
})

it('the invite-only note is in the secondary text colour', async () => {
  setup({ isInviteOnly: true })

  await screen.findByTestId('share-link')
  expect(
    window.getComputedStyle(screen.getByTestId('share-link-invite-only')).color
  ).toBe('var(--twake-palette-text-secondary)')
})

it('a room that is not invite-only shows no note', async () => {
  setup()

  await screen.findByTestId('share-link')
  expect(screen.queryByTestId('share-link-invite-only')).toBeNull()
})
