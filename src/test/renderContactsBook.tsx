// The Contacts tab over a big address book, for the perf spec and the bench
// of the search (#1356).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type Contact } from '@/domain/contact'
import { ContactsList } from '@/ui/ContactsScreen'
import { ChatAppProvider } from '@/ui/chatAppContext'

import { InMemoryChatRepository } from './fakes/InMemoryChatRepository'
import { InMemoryDirectory } from './fakes/InMemoryDirectory'
import { InMemoryEncryption } from './fakes/InMemoryEncryption'
import { InMemoryPresence } from './fakes/InMemoryPresence'
import { InMemoryRoomManagement } from './fakes/InMemoryRoomManagement'
import { chatPorts } from './fakes/chatPorts'
import { renderWithTheme } from './renderWithTheme'

/** « Person 000 » to « Person 799 », each with a Matrix id and no e-mail. */
export function addressBook(size: number): Contact[] {
  return Array.from({ length: size }, (_, i) => ({
    userId: `@u${String(i).padStart(3, '0')}:x`,
    displayName: `Person ${String(i).padStart(3, '0')}`,
    firstName: null,
    lastName: null,
    emails: [],
    phones: [],
    avatarUrl: null,
    contactId: `c${String(i)}`
  }))
}

export function renderContactsBook(book: readonly Contact[]): void {
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    directory: new InMemoryDirectory({ contacts: book }),
    presence: new InMemoryPresence()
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
}
