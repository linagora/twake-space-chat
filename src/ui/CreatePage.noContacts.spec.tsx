/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { type Contact } from '@/domain/contact'
import de from '@/locales/de.json'
import en from '@/locales/en.json'
import es from '@/locales/es.json'
import fr from '@/locales/fr.json'
import itLocale from '@/locales/it.json'
import ru from '@/locales/ru.json'
import vi from '@/locales/vi.json'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { CreatePage } from './CreatePage'

/*
 * Need of 2026-12-04 (Clément): a new B2C user has no contact, no room, no
 * recent person. On the Create page (/new), under the four kinds, the page
 * must not be blank: a Twake Chat panda says the user can find someone by
 * their full Matrix ID (@name:server), which already works (a full id typed
 * in the search gives a row). Never while the address book has not answered
 * (no flash), never with a contact or a recent person, never during a
 * search. A search without match says « No contact matches. » and the same
 * hint under it.
 */

jest.mock('./AppFrame', () => ({
  useOwnProfile: () => ({ name: 'Me', mxcUrl: null })
}))

jest.mock('react-router', () => ({
  useNavigate: () => jest.fn(),
  useLocation: () => ({ pathname: '/new', search: '', state: null, key: 'k' }),
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useParams: () => ({}),
  useMatch: () => null
}))

const VEXMIRA: Contact = {
  userId: '@vexmira:localhost',
  displayName: 'Vexmira Quill',
  firstName: null,
  lastName: null,
  emails: [],
  phones: [],
  avatarUrl: null
}

/** A ToM whose address book never answers. */
class SilentBook extends InMemoryDirectory {
  override fetchAddressBook(): Promise<readonly Contact[]> {
    return new Promise(() => undefined)
  }
}

async function renderPage(
  options: {
    /** `null`: no ToM at all. */
    directory?: InMemoryDirectory | null
    rooms?: ReturnType<typeof aRoom>[]
    lang?: 'en' | 'fr'
  } = {}
): Promise<void> {
  const {
    directory = new InMemoryDirectory({}),
    rooms = [],
    lang = 'en'
  } = options
  stubMediaBrowser()
  renderInChatApp(
    <I18nProvider lang={lang}>
      <CreatePage />
    </I18nProvider>,
    new InMemoryChatRepository({ rooms, messages: {} }),
    new InMemoryRoomManagement(),
    {},
    directory ? { directory } : {}
  )
  // Every read of the fakes answered: what is not on screen by then never is
  for (let tick = 0; tick < 6; tick += 1) {
    await act(() => new Promise(resolve => setTimeout(resolve, 0)))
  }
}

/** The text of a dotted key of a locale, undefined when it is missing. */
const word = (dictionary: unknown, path: string): string | undefined => {
  const found = path
    .split('.')
    .reduce<unknown>(
      (node, key) => (node as Record<string, unknown> | undefined)?.[key],
      dictionary
    )
  return typeof found === 'string' ? found : undefined
}

const search = (text: string): void => {
  fireEvent.change(screen.getByTestId('create-search'), {
    target: { value: text }
  })
}

const card = (): HTMLElement | null =>
  screen.queryByTestId('create-no-contacts')

describe('the Create page of a user with nobody to talk to', () => {
  it('shows the panda card under the kinds, with its title and the full-id hint', async () => {
    await renderPage()

    const empty = await screen.findByTestId('create-no-contacts')
    expect(screen.getByTestId('create-group')).toBeTruthy()
    expect(empty.textContent).toContain('No contacts yet')
    expect(empty.textContent).toContain('@name:server')
    const image = empty.querySelector('img')
    expect(image?.getAttribute('src')).toBe('/images/mascot-no-contacts.png')
    // Decorative: the title says it all
    expect(image?.getAttribute('alt')).toBe('')
  })

  it('shows it too where there is no ToM at all', async () => {
    await renderPage({ directory: null })

    expect(await screen.findByTestId('create-no-contacts')).toBeTruthy()
  })

  it('says it in French', async () => {
    await renderPage({ lang: 'fr' })

    const empty = await screen.findByTestId('create-no-contacts')
    expect(word(fr, 'create.noContacts.title')).toBeTruthy()
    expect(empty.textContent).toContain(word(fr, 'create.noContacts.title'))
    expect(empty.textContent).toMatch(/@\S+:\S+/)
  })

  it('shows nothing of it while the address book has not answered', async () => {
    await renderPage({ directory: new SilentBook({}) })

    expect(card()).toBeNull()
  })

  it('shows nothing of it when the address book holds a contact', async () => {
    await renderPage({
      directory: new InMemoryDirectory({ contacts: [VEXMIRA] })
    })
    await screen.findByRole('button', { name: /Vexmira Quill/ })

    expect(card()).toBeNull()
  })

  it('shows nothing of it when the user talks to someone (a direct room)', async () => {
    await renderPage({
      rooms: [
        aRoom({
          id: '!dm:localhost',
          name: 'Vexmira Quill',
          kind: 'direct',
          directUserId: VEXMIRA.userId
        })
      ]
    })

    expect(
      await screen.findByRole('heading', { name: 'People you talk to' })
    ).toBeTruthy()
    expect(card()).toBeNull()
  })

  it('shows nothing of it when the user has both a contact and a recent person, and lists them', async () => {
    await renderPage({
      directory: new InMemoryDirectory({ contacts: [VEXMIRA] }),
      rooms: [
        aRoom({
          id: '!dm:localhost',
          name: 'Orlen Marsh',
          kind: 'direct',
          directUserId: '@orlen:localhost'
        })
      ]
    })

    expect(
      await screen.findByRole('button', { name: /Vexmira Quill/ })
    ).toBeTruthy()
    expect(
      await screen.findByRole('button', { name: /Orlen Marsh/ })
    ).toBeTruthy()
    expect(card()).toBeNull()
  })

  it('shows nothing of it while something is typed in the search', async () => {
    await renderPage()
    await screen.findByTestId('create-no-contacts')

    search('z')

    await waitFor(() => {
      expect(card()).toBeNull()
    })
  })

  it('a search with no match says so and repeats the full-id hint under it', async () => {
    await renderPage()
    await screen.findByTestId('create-group')

    search('zz')

    expect(
      await screen.findByText('No contact matches.', {}, { timeout: 3000 })
    ).toBeTruthy()
    expect(screen.getByText(/@name:server/)).toBeTruthy()
    expect(card()).toBeNull()
  })

  // Guard: already true before the feature
  it('a full Matrix id typed in the search offers a row to open', async () => {
    await renderPage()
    await screen.findByTestId('create-group')

    search('@zorvane:example.org')

    expect(
      await screen.findByTestId('create-contact', {}, { timeout: 3000 })
    ).toBeTruthy()
  })
})

describe('the words of the empty Create page, in every language', () => {
  const dictionaries = { en, fr, de, es, it: itLocale, ru, vi }

  it.each(Object.entries(dictionaries))(
    '%s has the title of the empty state and the full-id hint with an @…:… example',
    (_lang, dictionary) => {
      expect(word(dictionary, 'create.noContacts.title')).toBeTruthy()
      expect(word(dictionary, 'contacts.typeFullId')).toMatch(/@\S+:\S+/)
    }
  )
})
