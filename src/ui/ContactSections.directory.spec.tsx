/** @jest-environment jsdom */
import { act, fireEvent, screen } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { type Contact } from '@/domain/contact'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { CreatePage } from './CreatePage'
import { PeopleSelect } from './PeopleSelect'
import { TYPING_SETTLE_MS } from './queries'

/*
 * The directory lookup of ToM is rate limited (100 a minute). A picker that
 * lists only the people it is given (« Assign roles », the ownership dialog)
 * never searches the directory: typing in it sends no request. The Create
 * page does search, and says « No contact matches. » only once ToM answered.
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

const ANN: Contact = {
  userId: '@ann:x',
  displayName: 'Ann',
  firstName: null,
  lastName: null,
  emails: [],
  phones: [],
  avatarUrl: null
}

const NO_MATCH = 'No contact matches.'

const settle = async (ms: number): Promise<void> => {
  await act(() => new Promise(resolve => setTimeout(resolve, ms)))
}

describe('a picker of given people', () => {
  // The caller filters its people by the text; the picker never searches the directory.
  const renderPicker = (
    people: Contact[],
    directory: InMemoryDirectory
  ): void => {
    stubMediaBrowser()
    renderInChatApp(
      <I18nProvider lang="en">
        <PeopleSelect
          people={people}
          query="zz"
          onQueryChange={() => undefined}
          picked={new Map()}
          onChange={() => undefined}
          idPrefix="p"
        />
      </I18nProvider>,
      new InMemoryChatRepository({}),
      undefined,
      {},
      { directory }
    )
  }

  it('sends no directory search while typing, and says nobody matches when the caller gives nobody', async () => {
    const directory = new InMemoryDirectory({ contacts: [ANN] })
    const search = jest.spyOn(directory, 'fetchContacts')
    renderPicker([], directory)

    await settle(TYPING_SETTLE_MS + 300)

    expect(search).not.toHaveBeenCalled()
    expect(screen.getByText(NO_MATCH)).toBeTruthy()
  })

  it('sends no directory search while typing, with a given person listed', async () => {
    const directory = new InMemoryDirectory({ contacts: [ANN] })
    const search = jest.spyOn(directory, 'fetchContacts')
    renderPicker([ANN], directory)

    await settle(TYPING_SETTLE_MS + 300)

    expect(search).not.toHaveBeenCalled()
    expect(screen.getByText('Ann')).toBeTruthy()
    expect(screen.queryByText(NO_MATCH)).toBeNull()
  })
})

describe('the Create page, searching the directory', () => {
  const type = (text: string): void => {
    fireEvent.change(screen.getByTestId('create-search'), {
      target: { value: text }
    })
  }

  it('never says « No contact matches. » while the directory has not answered', async () => {
    stubMediaBrowser()
    const directory = new InMemoryDirectory({})
    jest
      .spyOn(directory, 'fetchContacts')
      .mockImplementation(() => new Promise(() => undefined))
    renderInChatApp(
      <I18nProvider lang="en">
        <CreatePage />
      </I18nProvider>,
      new InMemoryChatRepository({ rooms: [], messages: {} }),
      undefined,
      {},
      { directory }
    )
    await settle(50)

    type('zz')
    await settle(TYPING_SETTLE_MS + 300)

    expect(screen.queryByText(NO_MATCH)).toBeNull()
  })
})
