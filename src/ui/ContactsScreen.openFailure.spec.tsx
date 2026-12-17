/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type Contact } from '@/domain/contact'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { ContactsList } from './ContactsScreen'
import { ChatAppProvider } from './chatAppContext'

/*
 * Need (refines D365): a contact pressed whose conversation cannot open says
 * why in an error toast: nobody holds the id, or the server of the person does
 * not answer (a wrong domain reads the same). Both offer « Delete » for a
 * contact the user added, where contacts can be removed, and only there; the
 * text of an unknown account proposes the deletion only with that button.
 */

const mockNavigate = jest.fn()
jest.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: '/contacts' })
}))
jest.mock('./AppFrame', () => ({ FramedShell: () => null }))

const UNREACHABLE =
  'Couldn’t reach this person’s server. Check their Matrix ID or try again later.'
const UNKNOWN =
  'No account found for @vexmira:far.example. Check the Matrix ID.'
const UNKNOWN_OR_DELETE =
  'No account found for @vexmira:far.example. Check the Matrix ID or delete this contact.'

const COLLEAGUE: Contact = {
  userId: '@vexmira:far.example',
  displayName: 'Vexmira Quill',
  firstName: null,
  lastName: null,
  emails: [],
  phones: [],
  avatarUrl: null
}
/** Added by the user: what their address book can remove. */
const OWN: Contact = { ...COLLEAGUE, contactId: 'c1' }

async function press(
  contact: Contact,
  failure: 'unknownUsers' | 'unreachableUsers',
  { canRemove = true } = {}
): Promise<void> {
  mockNavigate.mockClear()
  const roomManagement = new InMemoryRoomManagement()
  roomManagement[failure].add(contact.userId)
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement,
    directory: new InMemoryDirectory({ contacts: [contact] }),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  const value = {
    app: canRemove
      ? app
      : { ...app, contacts: { ...app.contacts, removeContact: null } },
    accountKey: 'a',
    userId: '@me:x'
  }
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider value={value}>
          {withToasts(<ContactsList />)}
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  fireEvent.click(await screen.findByRole('button', { name: /Vexmira Quill/ }))
  // An error toast stays until closed: it has a Close button
  await screen.findByRole('button', { name: 'Close' })
}

const deleteButton = (): HTMLElement | null =>
  screen.queryByRole('button', { name: 'Delete' })

describe('a contact whose conversation cannot open', () => {
  it('says the server does not answer, offers to delete a contact the user added, and deletes it', async () => {
    await press(OWN, 'unreachableUsers')

    expect(screen.queryByText(UNREACHABLE)).not.toBeNull()
    expect(mockNavigate).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Vexmira Quill/ })).toBeNull()
    })
  })

  it.each([
    ['a person of the organisation', COLLEAGUE, true],
    ['a contact where contacts cannot be removed', OWN, false]
  ])(
    'says the server does not answer, with no offer to delete %s',
    async (_, contact, canRemove) => {
      await press(contact, 'unreachableUsers', { canRemove })

      expect(screen.queryByText(UNREACHABLE)).not.toBeNull()
      expect(deleteButton()).toBeNull()
      expect(mockNavigate).not.toHaveBeenCalled()
    }
  )

  it('proposes to delete an unknown account the user added, and deletes it', async () => {
    await press(OWN, 'unknownUsers')

    expect(screen.queryByText(UNKNOWN_OR_DELETE)).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Vexmira Quill/ })).toBeNull()
    })
  })

  it('only says to check the id of an unknown person of the organisation', async () => {
    await press(COLLEAGUE, 'unknownUsers')

    expect(screen.queryByText(UNKNOWN)).not.toBeNull()
    expect(deleteButton()).toBeNull()
  })

  it('only says to check the id where contacts cannot be removed', async () => {
    await press(OWN, 'unknownUsers', { canRemove: false })

    expect(screen.queryByText(UNKNOWN)).not.toBeNull()
    expect(deleteButton()).toBeNull()
  })
})
