/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type Contact } from '@/domain/contact'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ContactCard } from './ContactCard'
import { ChatAppProvider } from './chatAppContext'
import { chatKeys } from './queries'

const mockComposeMail = jest.fn()
jest.mock('./MailCompose', () => ({
  useComposeMail: () => mockComposeMail
}))

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const bob = (overrides: Partial<Contact> = {}): Contact => ({
  userId: '@bob:localhost',
  displayName: 'Bob',
  firstName: 'Bob',
  lastName: '',
  avatarUrl: null,
  emails: [],
  phones: [],
  ...overrides
})

function renderCard(person?: Contact | null, directory?: Contact): void {
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  const client = new QueryClient()
  if (directory) {
    client.setQueryData(
      chatKeys.person('@a:localhost', '@bob:localhost'),
      directory
    )
  }
  renderWithTheme(
    <QueryClientProvider client={client}>
      <ChatAppProvider
        value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
      >
        <ContactCard userId="@bob:localhost" person={person} />
      </ChatAppProvider>
    </QueryClientProvider>
  )
}

describe('ContactCard', () => {
  beforeEach(() => {
    mockComposeMail.mockClear()
  })

  it('puts « Send an e-mail » at the right, on a line under the address and its copy', () => {
    renderCard(bob({ emails: ['bob@example.org'] }))

    const send = screen.getByTestId('profile-email-send')
    const line = send.parentElement
    if (!line) throw new Error('no line')
    expect(getComputedStyle(line).justifyContent).toBe('flex-end')
    expect(line.textContent).not.toContain('bob@example.org')
    // The address and its copy stay together, above it
    const address = screen.getByText('bob@example.org')
    expect(address.parentElement?.querySelector('button')).not.toBeNull()
    expect(address.parentElement?.contains(send)).toBe(false)
  })

  it('writes to the first address only', () => {
    renderCard(bob({ emails: ['first@example.org', 'second@example.org'] }))

    expect(screen.getByText('first@example.org')).toBeTruthy()
    expect(screen.queryByText('second@example.org')).toBeNull()
    fireEvent.click(screen.getByTestId('profile-email-send'))
    expect(mockComposeMail).toHaveBeenCalledWith('first@example.org')
  })

  it('shows the first phone only', () => {
    renderCard(bob({ phones: ['+33 1', '+33 2'] }))

    expect(screen.getByText('+33 1')).toBeTruthy()
    expect(screen.queryByText('+33 2')).toBeNull()
  })

  it('shows the Matrix id alone for a person nobody knows', () => {
    renderCard(null, bob({ emails: ['bob@example.org'] }))

    expect(screen.getByText('@bob:localhost')).toBeTruthy()
    expect(screen.queryByText('bob@example.org')).toBeNull()
    expect(screen.queryByTestId('profile-email-send')).toBeNull()
  })

  it('reads the person itself when the caller did not', () => {
    renderCard(undefined, bob({ emails: ['bob@example.org'] }))

    expect(screen.getByText('bob@example.org')).toBeTruthy()
  })
})
