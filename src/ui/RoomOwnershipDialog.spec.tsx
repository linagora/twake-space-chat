/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type RoomMemberDetail, NO_PERMISSIONS } from '@/domain/roomManagement'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomOwnershipDialog } from './RoomOwnershipDialog'
import { ChatAppProvider } from './chatAppContext'

const ME = '@me:test'
const ROOM = '!room:test'

const member = (userId: string, name: string): RoomMemberDetail => ({
  userId,
  name,
  avatarUrl: null,
  powerLevel: 0,
  role: 'member',
  isInvited: false,
  isBot: false,
  isReadOnly: false,
  isCreator: false,
  isOwner: false
})

function setup(members: RoomMemberDetail[]): void {
  const roomManagement = new InMemoryRoomManagement(ME)
  roomManagement.members.set(ROOM, members)
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
          <RoomOwnershipDialog
            roomId={ROOM}
            action="transfer"
            permissions={NO_PERMISSIONS}
            onClose={() => undefined}
          />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
}

describe('RoomOwnershipDialog', () => {
  it('says there is nobody to choose from when the creator is alone', async () => {
    setup([
      { ...member(ME, 'Me'), isCreator: true, isOwner: true, role: 'admin' }
    ])

    expect(
      await screen.findByText('No other members to choose from')
    ).toBeTruthy()
  })

  it('lists the other members and does not say nobody is left', async () => {
    setup([member(ME, 'Me'), member('@bob:test', 'Bob')])

    expect(await screen.findByText('Bob')).toBeTruthy()
    expect(screen.queryByText('No other members to choose from')).toBeNull()
  })

  it('says no match, not "no other members", when a search finds nobody', async () => {
    setup([member(ME, 'Me'), member('@bob:test', 'Bob')])
    await screen.findByText('Bob')

    fireEvent.change(screen.getByPlaceholderText('Search group members'), {
      target: { value: 'zzz' }
    })

    expect(await screen.findByText('No contact matches.')).toBeTruthy()
    expect(screen.queryByText('No other members to choose from')).toBeNull()
  })

  // With no right to change levels, every member is greyed with their role
  it('greys the creator as Owner', async () => {
    setup([
      member(ME, 'Me'),
      {
        ...member('@bob:test', 'Bob'),
        isCreator: true,
        isOwner: true,
        role: 'admin'
      }
    ])
    await screen.findByText('Bob')

    expect(screen.getByText('Owner')).toBeTruthy()
    expect(screen.queryByText('Admin')).toBeNull()
  })

  it('greys an admin who is not the creator as Admin, never Owner', async () => {
    setup([
      member(ME, 'Me'),
      { ...member('@bob:test', 'Bob'), role: 'admin', powerLevel: 80 }
    ])
    await screen.findByText('Bob')

    expect(screen.getByText('Admin')).toBeTruthy()
    expect(screen.queryByText('Owner')).toBeNull()
  })

  // jsdom draws no layout: the divider that cut the title can only be seen
  // through the class MUI gives a DialogContent with `dividers`.
  it('draws no divider line through the title', async () => {
    setup([member(ME, 'Me'), member('@bob:test', 'Bob')])
    await screen.findByText('Bob')

    const content = document.querySelector('.MuiDialogContent-root')
    expect(content).not.toBeNull()
    expect(content?.classList.contains('MuiDialogContent-dividers')).toBe(false)
  })
})
