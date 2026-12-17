/** @jest-environment jsdom */
import { act, fireEvent, screen } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { type Contact } from '@/domain/contact'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { CreatePage } from './CreatePage'

/*
 * Need of 2026-11-25 (Clément): the « + » of a space row opens the Create
 * page for that space. It says for which space, its four kinds (group, feed,
 * space, broadcast) each open their form with that space chosen as parent,
 * Back returns where the user was, and inside Twake Space the same under
 * `/embed/`.
 *
 * Need of 2026-11-29 (Clément, reverses « no contacts » of D822/D852): the
 * Create page of a space (« Create in space », « New group » of its row) shows,
 * as /new does, the search field and the contacts with the recent people,
 * each opening its direct conversation, beside the four kinds.
 */

const mockNavigate = jest.fn()
const mockLocation = { pathname: '/new', search: '' }
jest.mock('./AppFrame', () => ({
  useOwnProfile: () => ({ name: 'Me', mxcUrl: null })
}))

jest.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({ ...mockLocation, state: null, key: 'k' }),
  useSearchParams: () => [
    new URLSearchParams(mockLocation.search),
    () => undefined
  ],
  useParams: () => ({}),
  useMatch: () => null
}))

const SPACE = '!alpha:localhost'
const ROOM_PATH = `/rooms/${encodeURIComponent('!open:localhost')}`
const VEXMIRA: Contact = {
  userId: '@vexmira:localhost',
  displayName: 'Vexmira Quill',
  firstName: null,
  lastName: null,
  emails: [],
  phones: [],
  avatarUrl: null
}
/** In the address book only: no direct room with her yet. */
const ORLANDE: Contact = {
  ...VEXMIRA,
  userId: '@orlande:localhost',
  displayName: 'Orlande Brisk'
}

async function renderPage(
  pathname: string,
  search: string,
  lang: 'en' | 'fr' = 'en'
): Promise<void> {
  mockNavigate.mockClear()
  mockLocation.pathname = pathname
  mockLocation.search = search
  stubMediaBrowser()
  renderInChatApp(
    <I18nProvider lang={lang}>
      <CreatePage />
    </I18nProvider>,
    new InMemoryChatRepository({
      rooms: [
        aRoom({ id: SPACE, name: 'Alpha', isSpace: true }),
        aRoom({
          id: '!dm:localhost',
          name: 'Vexmira Quill',
          kind: 'direct',
          directUserId: VEXMIRA.userId
        })
      ],
      messages: {}
    }),
    new InMemoryRoomManagement(),
    {},
    { directory: new InMemoryDirectory({ contacts: [VEXMIRA, ORLANDE] }) }
  )
  // Every read of the fakes answered: what is not on screen by then never is
  for (let tick = 0; tick < 6; tick += 1) {
    await act(() => new Promise(resolve => setTimeout(resolve, 0)))
  }
}

const inSpace = `?parent=${encodeURIComponent(SPACE)}`

/** Where the last navigation went: its path and the parent it names. */
function lastNavigation(): { path: string; parent: string | null } {
  const target = (mockNavigate.mock.calls as unknown[][]).at(-1)?.[0]
  if (typeof target !== 'string') throw new Error('no navigation')
  const url = new URL(target, 'http://localhost')
  return { path: url.pathname, parent: url.searchParams.get('parent') }
}

/** A kind reads its name, then what it makes. */
const startsWith = (name: string): RegExp => new RegExp(`^${name}`)

const KINDS = [
  ['New group chat', 'group'],
  ['New feed', 'feed'],
  ['New space', 'space'],
  ['New broadcast', 'page']
] as const

describe('the Create page opened for a space (the « + » of its row)', () => {
  it('says for which space it creates, « Create in Alpha »', async () => {
    await renderPage('/new', inSpace)

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Create in Alpha' })
    ).toBeTruthy()
  })

  it('says it in French, « Créer dans Alpha »', async () => {
    await renderPage('/new', inSpace, 'fr')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Créer dans Alpha' })
    ).toBeTruthy()
  })

  it.each(KINDS)(
    '« %s » opens its form with the space already chosen as parent',
    async (name, kind) => {
      await renderPage('/new', inSpace)

      fireEvent.click(
        await screen.findByRole('button', { name: startsWith(name) })
      )

      expect(lastNavigation()).toEqual({
        path: `/new/${kind}`,
        parent: SPACE
      })
    }
  )

  it('opened beside a room, a kind opens its form beside that room, with the space as parent', async () => {
    await renderPage(`${ROOM_PATH}/new`, inSpace)

    fireEvent.click(
      await screen.findByRole('button', { name: startsWith('New feed') })
    )

    expect(lastNavigation()).toEqual({
      path: `${ROOM_PATH}/new/feed`,
      parent: SPACE
    })
  })

  it('offers the contacts, as /new does', async () => {
    await renderPage('/new', inSpace)
    await screen.findByRole('heading', { level: 1, name: 'Create in Alpha' })

    expect(
      screen.getAllByRole('button', { name: /Orlande Brisk/ }).length
    ).toBeGreaterThan(0)
  })

  it('offers the people the user talks to, as /new does', async () => {
    await renderPage('/new', inSpace)
    await screen.findByRole('heading', { level: 1, name: 'Create in Alpha' })

    expect(
      screen.getByRole('heading', { name: 'People you talk to' })
    ).toBeTruthy()
    expect(
      screen.getAllByRole('button', { name: /Vexmira Quill/ }).length
    ).toBeGreaterThan(0)
  })

  it('a contact opens its direct conversation, outside the space', async () => {
    await renderPage('/new', inSpace)
    await screen.findByRole('heading', { level: 1, name: 'Create in Alpha' })

    const [orlande] = screen.getAllByRole('button', { name: /Orlande Brisk/ })
    if (!orlande) throw new Error('no row for Orlande Brisk')
    fireEvent.click(orlande)
    await act(() => new Promise(resolve => setTimeout(resolve, 0)))

    expect(lastNavigation()).toEqual({
      path: `/rooms/${encodeURIComponent('!dm-@orlande:localhost')}`,
      parent: null
    })
  })

  it('shows the search field, as /new does', async () => {
    await renderPage('/new', inSpace)
    await screen.findByRole('heading', { level: 1, name: 'Create in Alpha' })

    expect(screen.getByPlaceholderText('Search')).toBeTruthy()
  })

  it('the search finds a contact by its name', async () => {
    await renderPage('/new', inSpace)
    await screen.findByRole('heading', { level: 1, name: 'Create in Alpha' })

    fireEvent.change(screen.getByPlaceholderText('Search'), {
      target: { value: 'Orl' }
    })
    for (let tick = 0; tick < 6; tick += 1) {
      await act(() => new Promise(resolve => setTimeout(resolve, 0)))
    }

    // The typed letters are highlighted: the name is split in the markup
    const rows = screen.getAllByRole('button').map(button => button.textContent)
    expect(rows.some(text => text.includes('Orlande Brisk'))).toBe(true)
    expect(rows.some(text => text.includes('Vexmira Quill'))).toBe(false)
  })

  it('in French too, the contacts and the search show', async () => {
    await renderPage('/new', inSpace, 'fr')
    await screen.findByRole('heading', { level: 1, name: 'Créer dans Alpha' })

    expect(screen.getByPlaceholderText('Rechercher')).toBeTruthy()
    expect(
      screen.getAllByRole('button', { name: /Orlande Brisk/ }).length
    ).toBeGreaterThan(0)
  })

  it('inside Twake Space, the contacts show too', async () => {
    await renderPage('/embed/new', inSpace)
    await screen.findByRole('heading', { level: 1, name: 'Create in Alpha' })

    expect(
      screen.getAllByRole('button', { name: /Orlande Brisk/ }).length
    ).toBeGreaterThan(0)
  })

  it('Back returns to the room the user was in', async () => {
    await renderPage(`${ROOM_PATH}/new`, inSpace)

    fireEvent.click(
      await screen.findByRole('button', { name: 'Back to the conversations' })
    )

    expect(lastNavigation().path).toBe(ROOM_PATH)
  })

  it('Back returns to the list when no room was open', async () => {
    await renderPage('/new', inSpace)

    fireEvent.click(
      await screen.findByRole('button', { name: 'Back to the conversations' })
    )

    expect(lastNavigation().path).toBe('/')
  })

  it.each(KINDS)(
    'inside Twake Space, « %s » opens its form under /embed/ with the space as parent',
    async (name, kind) => {
      await renderPage('/embed/new', inSpace)

      fireEvent.click(
        await screen.findByRole('button', { name: startsWith(name) })
      )

      expect(lastNavigation()).toEqual({
        path: `/embed/new/${kind}`,
        parent: SPACE
      })
    }
  )

  it('inside Twake Space, it also says for which space it creates', async () => {
    await renderPage('/embed/new', inSpace)

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Create in Alpha' })
    ).toBeTruthy()
  })
})

describe('the Create page opened without a space (the pen of the list)', () => {
  it('keeps its title « Create »', async () => {
    await renderPage('/new', '')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Create' })
    ).toBeTruthy()
  })

  it('still offers the contacts, each opening a direct conversation', async () => {
    await renderPage('/new', '')

    expect(
      (await screen.findAllByText('Vexmira Quill')).length
    ).toBeGreaterThan(0)
  })

  it('opens a form with no parent chosen', async () => {
    await renderPage('/new', '')

    fireEvent.click(
      await screen.findByRole('button', { name: startsWith('New group chat') })
    )

    expect(lastNavigation()).toEqual({ path: '/new/group', parent: null })
  })
})
