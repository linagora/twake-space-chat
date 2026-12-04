/** @jest-environment jsdom */
// Issue #1356: the Contacts tab with a large address book read the presence
// of every person of the list at once, on screen or not (a GET /presence per
// row, three watches per row), again at each return of the rows after a
// search. The presence is read only for the people shown on screen (or
// within a screen of it), once per person (D761: the poll itself watches 8
// people at most).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type Contact } from '@/domain/contact'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryPresence } from '@/test/fakes/InMemoryPresence'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ContactsList } from './ContactsScreen'
import { ChatAppProvider } from './chatAppContext'

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/contacts' })
}))
jest.mock('./AppFrame', () => ({ FramedShell: () => null }))

const PEOPLE = 200
const name = (i: number): string => `Person ${String(i).padStart(3, '0')}`
const idOf = (i: number): string => `@u${String(i).padStart(3, '0')}:x`
const book: Contact[] = Array.from({ length: PEOPLE }, (_, i) => ({
  userId: idOf(i),
  displayName: name(i),
  firstName: null,
  lastName: null,
  emails: [],
  phones: [],
  avatarUrl: null,
  contactId: `c${String(i)}`
}))
// The first screen of the list: what the user sees on arriving
const ON_SCREEN = 10
const onScreen = new Set(book.slice(0, ON_SCREEN).map(({ userId }) => userId))

// The browser tells what is on screen through IntersectionObserver; jsdom has
// none. This one reports nothing until `see` names the rows on screen
interface Fake {
  callback: IntersectionObserverCallback
  observed: Set<Element>
}
const observers: Fake[] = []
const original = globalThis.IntersectionObserver

function see(names: readonly string[]): void {
  act(() => {
    for (const fake of observers) {
      const entries = [...fake.observed]
        .filter(el => {
          const text = (el.closest('li') ?? el).textContent
          return names.some(shown => text.includes(shown))
        })
        .map(
          target =>
            ({ isIntersecting: true, target }) as IntersectionObserverEntry
        )
      if (entries.length > 0) {
        fake.callback(entries, {} as IntersectionObserver)
      }
    }
  })
}

async function settle(): Promise<void> {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 20))
  })
}

function renderContacts(): InMemoryPresence {
  const presence = new InMemoryPresence()
  presence.presences.set(idOf(0), {
    isOnline: true,
    isAway: false,
    isDoNotDisturb: false,
    lastActiveAt: null
  })
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    directory: new InMemoryDirectory({ contacts: book }),
    presence
  })
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:x' }}>
          <ContactsList />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  return presence
}

const firstScreen = book
  .slice(0, ON_SCREEN)
  .map(({ displayName }) => displayName)

beforeEach(() => {
  observers.length = 0
  globalThis.IntersectionObserver = class implements IntersectionObserver {
    readonly root = null
    readonly rootMargin = '0px'
    readonly scrollMargin = '0px'
    readonly thresholds = [0]
    private readonly fake: Fake
    constructor(callback: IntersectionObserverCallback) {
      this.fake = { callback, observed: new Set() }
      observers.push(this.fake)
    }
    observe(el: Element): void {
      this.fake.observed.add(el)
    }
    unobserve(el: Element): void {
      this.fake.observed.delete(el)
    }
    disconnect(): void {
      this.fake.observed.clear()
    }
    takeRecords(): IntersectionObserverEntry[] {
      return []
    }
  }
})
afterEach(() => {
  globalThis.IntersectionObserver = original
  jest.restoreAllMocks()
})

describe('the presence in Contacts (#1356)', () => {
  it('lists every person of the address book', async () => {
    renderContacts()
    expect(await screen.findAllByTestId('contact')).toHaveLength(PEOPLE)
  })

  it('a person on screen shows « Online »', async () => {
    renderContacts()
    await screen.findAllByTestId('contact')
    see(firstScreen)
    expect(await screen.findByText('Online')).toBeTruthy()
  })

  it('reads the presence of the people on screen only, once each', async () => {
    const presence = renderContacts()
    const reads = jest.spyOn(presence, 'fetchPresence')
    await screen.findAllByTestId('contact')
    see(firstScreen)
    await settle()

    const read = reads.mock.calls.map(([userId]) => userId)
    expect(read.filter(userId => !onScreen.has(userId))).toEqual([])
    expect(read.length).toBeLessThanOrEqual(ON_SCREEN)
  })

  it('watches each person on screen once, and nobody off screen', async () => {
    const presence = renderContacts()
    await screen.findAllByTestId('contact')
    see(firstScreen)
    await settle()

    const watched = presence.watches.map(([userId]) => userId)
    expect(watched.filter(userId => !onScreen.has(userId))).toEqual([])
    expect(watched.length).toBeLessThanOrEqual(ON_SCREEN)
  })

  it('a search typed and cleared reads no presence per row', async () => {
    const presence = renderContacts()
    const reads = jest.spyOn(presence, 'fetchPresence')
    await screen.findAllByTestId('contact')
    see(firstScreen)
    await settle()

    const field = screen.getByTestId('contacts-search')
    // Letter by letter, as typed: « Person 1 » keeps 100 people of 200
    for (const typed of ['P', 'Pe', 'Person', 'Person 1']) {
      fireEvent.change(field, { target: { value: typed } })
      await settle()
    }
    await waitFor(() => {
      expect(screen.getAllByTestId('contact')).toHaveLength(100)
    })
    fireEvent.change(field, { target: { value: '' } })
    await waitFor(() => {
      expect(screen.getAllByTestId('contact')).toHaveLength(PEOPLE)
    })
    // The same first screen comes back
    see(firstScreen)
    await settle()

    const read = reads.mock.calls.map(([userId]) => userId)
    expect(read.filter(userId => !onScreen.has(userId))).toEqual([])
    // Each of them read once in all: the answer of a moment ago is kept
    expect(read.length).toBeLessThanOrEqual(ON_SCREEN)
    const watched = presence.watches.map(([userId]) => userId)
    expect(watched.filter(userId => !onScreen.has(userId))).toEqual([])
    // Watched on arriving, and again when the first screen comes back
    expect(watched.length).toBeLessThanOrEqual(2 * ON_SCREEN)
  })
})
