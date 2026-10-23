/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { screen } from '@testing-library/react'

import { List } from '@linagora/twake-mui'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { DensityProvider } from '@/ds/Density/Density'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ContactRow } from './ContactRow'
import { ChatAppProvider } from './chatAppContext'

const app = createChatApp({
  ...chatPorts(new InMemoryChatRepository({})),
  roomManagement: new InMemoryRoomManagement(),
  encryption: new InMemoryEncryption({ validKey: 'k' }),
  verification: new InMemoryEncryption({ validKey: 'k' }),
  analytics: new InMemoryAnalytics()
})

const bob = {
  userId: '@bob:localhost',
  displayName: 'Bob',
  firstName: null,
  lastName: null,
  emails: ['bob@example.org'],
  phones: [],
  avatarUrl: null
}

const renderRow = (compact: boolean, query = ''): void => {
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:x' }}>
          <DensityProvider compact={compact}>
            <List>
              <ContactRow contact={bob} query={query} isDetailed />
            </List>
          </DensityProvider>
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
}

describe('ContactRow', () => {
  // Every personalisation choice applies to every row (D349)
  it('shows the id and the e-mail in Comfortable, one line in Compact', () => {
    renderRow(false)
    expect(screen.getByText('@bob:localhost')).toBeTruthy()
    expect(screen.getByText('bob@example.org')).toBeTruthy()
    document.body.innerHTML = ''
    renderRow(true)
    expect(screen.queryByText('@bob:localhost')).toBeNull()
    expect(screen.getByText('bob@example.org')).toBeTruthy()
  })

  // The Stack of a line is a column: each piece of a highlight as its own
  // child would sit on its own line (QA audit, 2026-10-23)
  it('keeps a highlighted id on one line', () => {
    renderRow(false, 'bob')
    for (const mark of screen.getAllByTestId('highlight')) {
      expect(getComputedStyle(mark.parentElement as Element).display).not.toBe(
        'flex'
      )
    }
  })
})
