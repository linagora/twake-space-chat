/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { PeopleSelect } from './PeopleSelect'
import { ChatAppProvider } from './chatAppContext'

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

describe('PeopleSelect', () => {
  it('unticks a picked person from the strip, and gives the focus back to the search', () => {
    const onChange = jest.fn()
    renderWithTheme(
      <I18nProvider lang="en">
        <QueryClientProvider client={new QueryClient()}>
          <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:x' }}>
            <PeopleSelect
              people={[ann]}
              query=""
              onQueryChange={() => undefined}
              picked={new Map([['@ann:x', { name: 'Ann', avatarUrl: null }]])}
              onChange={onChange}
              idPrefix="p"
            />
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    )
    expect(screen.getByTestId('p-picked-person').textContent).toContain('Ann')
    fireEvent.click(screen.getByRole('button', { name: 'Remove Ann' }))
    expect(onChange).toHaveBeenCalledWith(new Map())
    expect(document.activeElement).toBe(screen.getByTestId('p-search'))
  })

  it('says how many people a search finds', () => {
    renderWithTheme(
      <I18nProvider lang="en">
        <QueryClientProvider client={new QueryClient()}>
          <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:x' }}>
            <PeopleSelect
              people={[ann]}
              query="an"
              onQueryChange={() => undefined}
              picked={new Map()}
              onChange={() => undefined}
              idPrefix="p"
            />
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    )
    expect(screen.getByRole('status').textContent).toBe('1 person found')
  })
})
