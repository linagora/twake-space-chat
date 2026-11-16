/** @jest-environment jsdom */
// #1244: a Matrix id typed in full (@name:server) finds that person, whichever
// search of the app it is typed in. The directory holds nobody here: the
// person can only come from the id itself.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { AddMembersDialog } from './AddMembersDialog'
import { ContactsList } from './ContactsScreen'
import { CreateGroupPeople } from './CreateGroupPeople'
import { ChatAppProvider } from './chatAppContext'
import { DirectPerson } from './create/DirectPerson'

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/contacts' })
}))
jest.mock('./AppFrame', () => ({ FramedShell: () => null }))

const ID = '@zoe.martin:other.example.org'

function render(ui: ReactElement): void {
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    directory: new InMemoryDirectory({}),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:x' }}>
          {ui}
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
}

const type = (testId: string, value: string): void => {
  fireEvent.change(screen.getByTestId(testId), { target: { value } })
}

describe('a Matrix id typed in full (#1244)', () => {
  it('finds the person in the Contacts search', async () => {
    render(<ContactsList />)
    type('contacts-search', ID)

    expect((await screen.findAllByText(ID)).length).toBeGreaterThan(0)
    expect(screen.queryByText('No contact matches.')).toBeNull()
  })

  it('offers the person when picking the people of a new group', async () => {
    render(
      <CreateGroupPeople
        back={null}
        picked={new Map()}
        onChange={() => undefined}
        onNext={() => undefined}
        onCancel={() => undefined}
      />
    )
    type('create-people-search', ID)

    expect((await screen.findAllByText(ID)).length).toBeGreaterThan(0)
  })

  it('offers the person when picking who to message', async () => {
    render(<DirectPerson person={null} onPick={() => undefined} />)
    type('create-person-search', ID)

    expect((await screen.findAllByText(ID)).length).toBeGreaterThan(0)
  })

  it('offers the person when adding members to a room', async () => {
    render(
      <AddMembersDialog
        roomId="!room:x"
        memberIds={new Set()}
        onClose={() => undefined}
        onInvited={() => undefined}
      />
    )
    fireEvent.change(await screen.findByRole('textbox'), {
      target: { value: ID }
    })

    expect((await screen.findAllByText(ID)).length).toBeGreaterThan(0)
  })

  it('offers nobody for an id that is not complete', () => {
    render(<DirectPerson person={null} onPick={() => undefined} />)
    type('create-person-search', '@zoe.martin:')

    expect(screen.queryByText('@zoe.martin:')).toBeNull()
  })
})
