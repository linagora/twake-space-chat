/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { SecuritySettings } from './SecuritySettings'
import { ChatAppProvider } from './chatAppContext'

// Need of 2026-11-19 (feedback batch, lot B): in Settings > Security and
// devices, each blocked person shows as an item of the contact list: avatar,
// name, Matrix id, and the « Unblock user » button. Only the id text showed.
const BOB = {
  userId: '@bob:localhost',
  displayName: 'Bob Martin',
  firstName: null,
  lastName: null,
  emails: [],
  phones: [],
  avatarUrl: null
}

function setup(
  ignored: string[],
  contacts = [BOB]
): { repository: InMemoryChatRepository } {
  const repository = new InMemoryChatRepository({})
  repository.ignoredUsers = ignored
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    directory: new InMemoryDirectory({ contacts })
  })
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider
          value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
        >
          <SecuritySettings />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  return { repository }
}

async function firstPerson(): Promise<HTMLElement> {
  const [person] = await screen.findAllByTestId('ignored-person')
  if (!person) throw new Error('no blocked person shown')
  return person
}

describe('SecuritySettings, the blocked people', () => {
  it('shows a blocked person with their name and Matrix id, as a contact row', async () => {
    setup([BOB.userId])

    const person = await firstPerson()
    expect(await within(person).findByText('Bob Martin')).toBeTruthy()
    expect(within(person).getByText('@bob:localhost')).toBeTruthy()
  })

  it('draws the avatar of the blocked person', async () => {
    setup([BOB.userId])

    const person = await firstPerson()
    // The avatar of a person is an image-like element named after them
    expect(person.querySelector('[class*="MuiAvatar"]')).not.toBeNull()
  })

  it('unblocks the person with the « Unblock user » button of their row', async () => {
    const { repository } = setup([BOB.userId])

    const person = await firstPerson()
    fireEvent.click(
      within(person).getByRole('button', { name: 'Unblock user' })
    )

    await waitFor(() => {
      expect(repository.ignoredUsers).toEqual([])
    })
    await waitFor(() => {
      expect(screen.queryAllByTestId('ignored-person')).toHaveLength(0)
    })
  })

  it('keeps the Matrix id as the name of a person the directory does not know', async () => {
    setup(['@ghost:localhost'])

    const person = await firstPerson()
    expect(
      within(person).getAllByText('@ghost:localhost').length
    ).toBeGreaterThan(0)
    expect(
      within(person).getByRole('button', { name: 'Unblock user' })
    ).toBeTruthy()
  })

  // Audit of 2026-11-19: the name falls back on the id, which then showed twice
  it('shows the id once for a person the directory does not know', async () => {
    setup(['@ghost:localhost'])

    const person = await firstPerson()
    expect(within(person).getAllByText('@ghost:localhost')).toHaveLength(1)
  })

  // The old title attribute is gone: a long id must wrap, not be cut
  it('wraps a very long id instead of cutting it with an ellipsis', async () => {
    const id = `@${'a'.repeat(80)}:localhost`
    setup([id])

    const person = await firstPerson()
    const [idElement] = within(person).getAllByText(id)
    if (!idElement) throw new Error('id not shown')
    for (
      let el: HTMLElement | null = idElement;
      el && el !== person;
      el = el.parentElement
    ) {
      const style = getComputedStyle(el)
      expect(style.textOverflow).not.toBe('ellipsis')
      expect(style.whiteSpace).not.toBe('nowrap')
    }
    expect(['anywhere', 'break-word']).toContain(
      getComputedStyle(idElement).overflowWrap
    )
  })
})
