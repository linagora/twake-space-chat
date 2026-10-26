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
import { contactSearchKey } from './useContactChoices'

const app = createChatApp({
  ...chatPorts(new InMemoryChatRepository({})),
  roomManagement: new InMemoryRoomManagement(),
  encryption: new InMemoryEncryption({ validKey: 'k' }),
  verification: new InMemoryEncryption({ validKey: 'k' }),
  analytics: new InMemoryAnalytics()
})

const ann = {
  userId: '@ann:x',
  displayName: 'Ann',
  firstName: null,
  lastName: null,
  emails: [],
  phones: [],
  avatarUrl: null
}

const renderSections = (query: string, client = new QueryClient()): void => {
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider client={client}>
        <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:x' }}>
          <ContactSections
            contacts={[]}
            recent={[ann]}
            query={query}
            rowProps={() => ({})}
          />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
}

describe('ContactSections', () => {
  it('says nobody matches only from 2 letters, once the directory answered', () => {
    renderSections('z')
    expect(screen.queryByText('No contact matches.')).toBeNull()
    document.body.innerHTML = ''

    // The directory still searching « zz »: not yet « nobody »
    const client = new QueryClient()
    void client.query({
      queryKey: contactSearchKey('a', 'zz'),
      queryFn: () => new Promise(() => undefined)
    })
    renderSections('zz', client)
    expect(screen.queryByText('No contact matches.')).toBeNull()
    document.body.innerHTML = ''

    renderSections('zz')
    expect(screen.getByText('No contact matches.')).toBeTruthy()
  })

  it('offers « People you talk to » before any search only', () => {
    renderSections('')
    expect(screen.getByText('People you talk to')).toBeTruthy()
    expect(screen.getByText('Ann')).toBeTruthy()
    document.body.innerHTML = ''

    renderSections('a')
    expect(screen.queryByText('People you talk to')).toBeNull()
  })
})
