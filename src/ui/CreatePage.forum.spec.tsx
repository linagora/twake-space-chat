/** @jest-environment jsdom */
import { act, fireEvent, screen } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { CreatePage } from './CreatePage'

/*
 * Need (D949, D187, Clément 2026-12-16): on the Create page (/new), a
 * « Forum » kind sits with the group chat, the feed, the Space and the
 * broadcast. It opens the form of a forum: /new/forum.
 */

const mockNavigate = jest.fn()
jest.mock('./AppFrame', () => ({
  useOwnProfile: () => ({ name: 'Me', mxcUrl: null })
}))
jest.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: '/new', search: '', state: null, key: 'k' }),
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useParams: () => ({}),
  useMatch: () => null
}))

async function renderPage(lang: 'en' | 'fr' = 'en'): Promise<void> {
  mockNavigate.mockReset()
  stubMediaBrowser()
  renderInChatApp(
    <I18nProvider lang={lang}>
      <CreatePage />
    </I18nProvider>,
    new InMemoryChatRepository({ rooms: [], messages: {} }),
    new InMemoryRoomManagement(),
    {},
    { directory: new InMemoryDirectory({}) }
  )
  for (let tick = 0; tick < 4; tick += 1) {
    await act(() => new Promise(resolve => setTimeout(resolve, 0)))
  }
}

describe('the Create page', () => {
  it('offers a forum, named and described', async () => {
    await renderPage()

    const entry = screen.getByTestId('create-forum')
    expect(entry.textContent).toContain('New forum')
    // The description says what it is for, in words of the user
    expect(entry.textContent).toMatch(/bug|idea|vote/i)
  })

  it('keeps the other kinds', async () => {
    await renderPage()

    for (const kind of ['group', 'feed', 'space', 'page', 'forum']) {
      expect(screen.getByTestId(`create-${kind}`)).toBeTruthy()
    }
  })

  it('draws the forum with an icon of its own, not the one of the group chat', async () => {
    await renderPage()

    const iconOf = (kind: string): string =>
      screen.getByTestId(`create-${kind}`).querySelector('svg')?.innerHTML ?? ''
    expect(iconOf('forum')).not.toBe('')
    for (const other of ['group', 'feed', 'space', 'page']) {
      expect(iconOf('forum')).not.toBe(iconOf(other))
    }
  })

  it('a click opens the form of a forum', async () => {
    await renderPage()

    fireEvent.click(screen.getByTestId('create-forum'))

    expect(mockNavigate).toHaveBeenCalledWith('/new/forum')
  })

  it('is offered in French', async () => {
    await renderPage('fr')

    expect(screen.getByTestId('create-forum').textContent).toMatch(/forum/i)
    expect(screen.getByTestId('create-forum').textContent).not.toContain(
      'New forum'
    )
  })
})
