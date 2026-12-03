/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { ContactsList } from './ContactsScreen'
import { ChatAppProvider } from './chatAppContext'
import { showToast } from './toasts'
import { contactSearchKey } from './useContactChoices'

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/contacts' })
}))
jest.mock('./AppFrame', () => ({ FramedShell: () => null }))

const app = createChatApp({
  ...chatPorts(new InMemoryChatRepository({})),
  roomManagement: new InMemoryRoomManagement(),
  encryption: new InMemoryEncryption({ validKey: 'k' }),
  verification: new InMemoryEncryption({ validKey: 'k' }),
  analytics: new InMemoryAnalytics()
})

describe('ContactsList', () => {
  it('an empty address book searched says nobody matches, not « no contacts »', async () => {
    renderWithTheme(
      <I18nProvider lang="en">
        <QueryClientProvider client={new QueryClient()}>
          <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:x' }}>
            <ContactsList />
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    )
    expect(await screen.findByText('No contacts yet.')).toBeTruthy()
    fireEvent.change(screen.getByTestId('contacts-search'), {
      target: { value: 'zz' }
    })
    // Shown, and said in the live region (A10Y-6)
    expect(await screen.findAllByText('No contact matches.')).toHaveLength(2)
    expect(screen.queryByText('No contacts yet.')).toBeNull()
    expect(screen.getByRole('status').textContent).toBe('No contact matches.')
  })

  // ToM down: the page keeps what it showed when an outage read as an empty
  // book (#1050, Clément, 2026-11-08: only « Schedule a meeting » says it)
  it('with ToM down, says there are no contacts, as with an empty book', async () => {
    const directory = new InMemoryDirectory({})
    jest
      .spyOn(directory, 'fetchAddressBook')
      .mockRejectedValue(new Error('ToM answered 500'))
    const withTom = createChatApp({
      ...chatPorts(new InMemoryChatRepository({})),
      roomManagement: new InMemoryRoomManagement(),
      directory,
      encryption: new InMemoryEncryption({ validKey: 'k' }),
      verification: new InMemoryEncryption({ validKey: 'k' }),
      analytics: new InMemoryAnalytics()
    })
    renderWithTheme(
      <I18nProvider lang="en">
        {/* As main.tsx builds it: no retry */}
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <ChatAppProvider
            value={{ app: withTom, accountKey: 'a', userId: '@me:x' }}
          >
            <ContactsList />
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    )

    expect(await screen.findByText('No contacts yet.')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says nobody matches only once the directory answered', async () => {
    const client = new QueryClient()
    void client.query({
      queryKey: contactSearchKey('a', 'zz'),
      queryFn: () => new Promise(() => undefined)
    })
    renderWithTheme(
      <I18nProvider lang="en">
        <QueryClientProvider client={client}>
          <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:x' }}>
            <ContactsList />
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    )
    expect(await screen.findByText('No contacts yet.')).toBeTruthy()
    fireEvent.change(screen.getByTestId('contacts-search'), {
      target: { value: 'zz' }
    })
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(screen.queryByText('No contact matches.')).toBeNull()
  })
})

// The toasts of Contacts (D333, D374, D636): « Contact added. » goes after
// the one duration of a toast without action
describe('the toasts of Contacts', () => {
  async function wait(ms: number): Promise<void> {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(ms)
    })
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0)
    })
  }

  async function addContact(): Promise<void> {
    const withBook = createChatApp({
      ...chatPorts(new InMemoryChatRepository({})),
      roomManagement: new InMemoryRoomManagement(),
      encryption: new InMemoryEncryption({ validKey: 'k' }),
      verification: new InMemoryEncryption({ validKey: 'k' }),
      analytics: new InMemoryAnalytics(),
      directory: new InMemoryDirectory({})
    })
    renderWithTheme(
      <I18nProvider lang="en">
        <QueryClientProvider client={new QueryClient()}>
          <ChatAppProvider
            value={{ app: withBook, accountKey: 'a', userId: '@me:x' }}
          >
            {withToasts(<ContactsList />)}
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    )
    await wait(0)
    fireEvent.click(screen.getByTestId('contacts-add'))
    await wait(300)
    fireEvent.change(screen.getByTestId('new-contact-id'), {
      target: { value: '@peer:x' }
    })
    fireEvent.click(screen.getByTestId('new-contact-save'))
    await wait(300)
  }

  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('a contact added says « Contact added. »', async () => {
    await addContact()
    expect(screen.queryByText('Contact added.')).not.toBe(null)
  })

  it('« Contact added. » goes after the one duration of a toast without action', async () => {
    await addContact()
    await wait(3500)
    expect(screen.queryByText('Contact added.')).not.toBe(null)
    await wait(1000)
    expect(screen.queryByText('Contact added.')).toBe(null)
  })

  // A new search: what was said of the last action of Contacts goes, a toast
  // of another screen stays (D374, D636)
  it('typing in the search closes « Contact added. » and keeps a toast of another kind', async () => {
    await addContact()
    act(() => {
      showToast({ message: 'Link copied' })
    })
    fireEvent.change(screen.getByTestId('contacts-search'), {
      target: { value: 'p' }
    })
    await wait(300)
    expect(screen.queryByText('Contact added.')).toBe(null)
    expect(screen.queryByText('Link copied')).not.toBe(null)
  })
})

// Emil audit, 2026-12-03 (layout-shift): the dialog « New contact ».
describe('the dialog New contact', () => {
  async function openDialog(): Promise<HTMLElement> {
    const withBook = createChatApp({
      ...chatPorts(new InMemoryChatRepository({})),
      roomManagement: new InMemoryRoomManagement(),
      encryption: new InMemoryEncryption({ validKey: 'k' }),
      verification: new InMemoryEncryption({ validKey: 'k' }),
      analytics: new InMemoryAnalytics(),
      directory: new InMemoryDirectory({})
    })
    renderWithTheme(
      <I18nProvider lang="en">
        <QueryClientProvider client={new QueryClient()}>
          <ChatAppProvider
            value={{ app: withBook, accountKey: 'a', userId: '@me:x' }}
          >
            <ContactsList />
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    )
    fireEvent.click(await screen.findByTestId('contacts-add'))
    return screen.findByTestId('new-contact-id')
  }

  it('does not capitalise, correct or spell-check a Matrix id or an e-mail', async () => {
    const field = await openDialog()

    expect(field.getAttribute('autocapitalize')).toBe('none')
    expect(field.getAttribute('autocorrect')).toBe('off')
    expect(field.getAttribute('spellcheck')).toBe('false')
  })

  it('has a place for the error of the id before it is wrong, and says it in that place', async () => {
    const field = await openDialog()
    const placeId = field.getAttribute('aria-describedby')

    // Reserved: there before any error, empty of words
    expect(placeId).not.toBeNull()
    const place = document.getElementById(placeId ?? '')
    expect(place).not.toBeNull()
    expect(screen.queryByText('Enter an ID like @name:server.')).toBeNull()

    fireEvent.change(field, { target: { value: '@@@' } })

    expect(field.getAttribute('aria-describedby')).toBe(placeId)
    expect(place?.textContent).toBe('Enter an ID like @name:server.')
  })
})
