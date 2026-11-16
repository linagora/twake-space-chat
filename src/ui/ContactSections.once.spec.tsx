/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { screen } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ContactSections } from './ContactSections'
import { ChatAppProvider } from './chatAppContext'

// UI bench 2026-11-16, group creation: Bob, a contact and the person of a
// direct room, showed twice, under « People you talk to » and again under
// « B ». One person is one row (D376 adds a section for the people one talks
// to, it does not ask for a second row).

const app = createChatApp({
  ...chatPorts(new InMemoryChatRepository({})),
  roomManagement: new InMemoryRoomManagement(),
  encryption: new InMemoryEncryption({ validKey: 'k' }),
  verification: new InMemoryEncryption({ validKey: 'k' }),
  analytics: new InMemoryAnalytics()
})

const person = (userId: string, displayName: string): never =>
  ({
    userId,
    displayName,
    firstName: null,
    lastName: null,
    emails: [],
    phones: [],
    avatarUrl: null
  }) as never

const bob = person('@bob:x', 'Bob')
const carl = person('@carl:x', 'Carl')

function renderSections(contacts: never[], recent: never[]): void {
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:x' }}>
          <ContactSections
            contacts={contacts}
            recent={recent}
            query=""
            rowProps={() => ({ role: 'checkbox' })}
          />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
}

describe('a person in the contact sections of a picker', () => {
  it('shows once when she is a contact and someone one talks to', () => {
    renderSections([bob, carl], [bob])

    expect(screen.getAllByText('Bob')).toHaveLength(1)
    expect(screen.getAllByRole('checkbox', { name: /Bob/ })).toHaveLength(1)
  })

  it('still lists the others of the address book', () => {
    renderSections([bob, carl], [bob])

    expect(screen.getAllByText('Carl')).toHaveLength(1)
    expect(screen.getByText('People you talk to')).toBeTruthy()
  })

  it('shows every contact once when nobody is in the talked-to section', () => {
    renderSections([bob, carl], [])

    expect(screen.getAllByRole('checkbox')).toHaveLength(2)
  })
})
