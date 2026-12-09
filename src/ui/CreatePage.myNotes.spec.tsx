/** @jest-environment jsdom */
import { act, fireEvent, screen } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { type Contact } from '@/domain/contact'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { CreatePage } from './CreatePage'

/*
 * Need: « My notes (you) » (« Mes notes (vous) »), a room to message oneself,
 * is the first row of the Create page, before the contacts, with the avatar
 * of the user. Pressing it opens the notes room, made on the first press, the
 * same room on the next ones. A failure is told, nobody is taken anywhere.
 */

const mockNavigate = jest.fn<undefined, [string]>()
jest.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: '/new', search: '', state: null, key: 'k' }),
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useParams: () => ({}),
  useMatch: () => null
}))
let mockOwnAvatar: string | null = null
jest.mock('./AppFrame', () => ({
  useOwnProfile: () => ({ name: 'Me', mxcUrl: mockOwnAvatar })
}))

const BOB: Contact = {
  userId: '@bob:localhost',
  displayName: 'Bob Contact',
  firstName: null,
  lastName: null,
  emails: [],
  phones: [],
  avatarUrl: null
}

async function renderPage(
  lang: 'en' | 'fr' = 'en',
  roomManagement = new InMemoryRoomManagement()
): Promise<InMemoryRoomManagement> {
  mockNavigate.mockClear()
  stubMediaBrowser()
  renderInChatApp(
    <I18nProvider lang={lang}>
      <CreatePage />
    </I18nProvider>,
    new InMemoryChatRepository({ rooms: [], messages: {} }),
    roomManagement,
    {},
    { directory: new InMemoryDirectory({ contacts: [BOB] }) }
  )
  for (let tick = 0; tick < 6; tick += 1) {
    await act(() => new Promise(resolve => setTimeout(resolve, 0)))
  }
  return roomManagement
}

const settle = (): Promise<void> =>
  act(() => new Promise<void>(resolve => setTimeout(resolve, 0)))

describe('the Create page, « My notes (you) »', () => {
  beforeEach(() => {
    mockOwnAvatar = null
  })

  it('offers « My notes (you) » before the contacts', async () => {
    await renderPage()

    const notes = await screen.findByTestId('create-my-notes')
    const contact = await screen.findByTestId('create-contact')

    expect(notes.textContent).toContain('My notes (you)')
    expect(
      notes.compareDocumentPosition(contact) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it('says « Mes notes (vous) » in French', async () => {
    await renderPage('fr')

    expect(
      (await screen.findByTestId('create-my-notes')).textContent
    ).toContain('Mes notes (vous)')
  })

  it('opens the notes room, named and with the avatar of the user, and goes to it', async () => {
    mockOwnAvatar = 'mxc://localhost/me-avatar'
    const management = await renderPage()

    fireEvent.click(await screen.findByTestId('create-my-notes'))
    await settle()

    expect(management.notesRequests).toEqual([
      { name: 'My notes', avatarUrl: 'mxc://localhost/me-avatar' }
    ])
    expect(mockNavigate).toHaveBeenCalledWith(
      `/rooms/${encodeURIComponent('!notes1')}`,
      expect.anything()
    )
  })

  it('names the room in the language of the user', async () => {
    const management = await renderPage('fr')

    fireEvent.click(await screen.findByTestId('create-my-notes'))
    await settle()

    expect(management.notesRequests).toEqual([
      { name: 'Mes notes', avatarUrl: null }
    ])
  })

  it('goes to the same room the second time', async () => {
    await renderPage()

    fireEvent.click(await screen.findByTestId('create-my-notes'))
    await settle()
    fireEvent.click(await screen.findByTestId('create-my-notes'))
    await settle()

    const targets = mockNavigate.mock.calls.map(call => call[0])
    expect(targets).toHaveLength(2)
    expect(targets[1]).toBe(targets[0])
  })

  it('tells that it failed and goes nowhere', async () => {
    const management = new InMemoryRoomManagement()
    management.failWith('request_failed')
    await renderPage('en', management)

    fireEvent.click(await screen.findByTestId('create-my-notes'))

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('shows no error before anything failed', async () => {
    await renderPage()
    await screen.findByTestId('create-my-notes')

    expect(screen.queryByRole('alert')).toBeNull()
  })
})
