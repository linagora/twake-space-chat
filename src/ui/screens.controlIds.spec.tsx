/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type Contact } from '@/domain/contact'
import { computeRole, type RoomMemberDetail } from '@/domain/roomManagement'
import { aMessage, aRoom, aThread } from '@/test/builders'
import { controlsWithoutOwnId, idsNamingPeople } from '@/test/controlIds'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryPresence } from '@/test/fakes/InMemoryPresence'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { ActivityScreen } from './ActivityScreen'
import { AddAccountDialog } from './AddAccountDialog'
import { AddMembersDialog } from './AddMembersDialog'
import { ContactsScreen } from './ContactsScreen'
import { CreatePage } from './CreatePage'
import { CreateRoomScreen } from './CreateRoomScreen'
import { MessageDialogs } from './MessageDialogs'
import { PersonalizeDialog } from './PersonalizeDialog'
import { PollDialog } from './PollDialog'
import { StatusDialog } from './StatusDialog'
import { ThreadPanel } from './ThreadPanel'
import { ChatAppProvider } from './chatAppContext'

/*
 * Need of 2026-11-09 (Clément): « every feature, button and action is
 * tracked ». Each control of Activity, Contacts, Create, a thread and the
 * dialogs used most has its own static test id, shared by the repeated rows,
 * and none names a person or a room.
 */

jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/', search: '', state: null, key: 'k' }),
  useMatch: () => null,
  useNavigate: () => () => undefined,
  useParams: () => ({}),
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigationType: () => 'POP',
  NavigationType: { Replace: 'REPLACE', Pop: 'POP', Push: 'PUSH' },
  Navigate: () => null
}))
jest.mock('@/app/session', () => ({
  useSession: () => ({
    signOut: () => Promise.resolve(),
    state: { status: 'ready', accounts: [], activeUserId: null }
  })
}))
// The frame around a screen: its panes, nothing else
jest.mock('./AppFrame', () => ({
  FramedShell: ({ start, main }: { start: unknown; main: unknown }) => (
    <>
      {start}
      {main}
    </>
  ),
  useOwnProfile: () => ({ name: 'quillon', mxcUrl: undefined })
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: object) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
    lang: 'en'
  })
}))

// Lowercase letters only: an id built from them would pass as a static one
const ME = '@quillon:zorghs'
const PEER = '@vexmira:zorghs'
const ROOM = '!zorgid:zorghs'
const PRIVATE = ['quillon', 'vexmira', 'zorgid', 'zorghs', 'zorgroom']

const member = (userId: string, name: string): RoomMemberDetail => ({
  userId,
  name,
  avatarUrl: null,
  powerLevel: 0,
  role: computeRole(0),
  isInvited: false,
  isBot: false,
  isReadOnly: false,
  isCreator: false,
  isOwner: false
})

const VEXMIRA: Contact = {
  userId: PEER,
  displayName: 'vexmira',
  firstName: 'vexmira',
  lastName: '',
  avatarUrl: null,
  emails: ['vexmira@zorghs.test'],
  phones: []
}

const ROOT = aMessage({
  id: '$root',
  senderId: PEER,
  senderName: 'vexmira',
  text: 'a thread of vexmira',
  sentAt: 1000,
  thread: aThread({ threadId: '$root' })
})

async function renderScreen(ui: ReactElement): Promise<void> {
  stubMediaBrowser()
  Object.assign(performance, {
    getEntriesByName: () => [],
    mark: () => undefined,
    measure: () => undefined
  })
  const repository = new InMemoryChatRepository({
    rooms: [
      aRoom({ id: ROOM, name: 'zorgroom' }),
      aRoom({
        id: '!zorgdm:zorghs',
        name: 'vexmira',
        kind: 'direct',
        directUserId: PEER
      })
    ],
    messages: {
      [ROOM]: [
        ROOT,
        aMessage({
          id: '$own',
          senderId: ME,
          senderName: 'quillon',
          text: 'mine',
          sentAt: 2000,
          isOwn: true
        })
      ]
    }
  })
  repository.syncState = 'ready'
  const roomManagement = new InMemoryRoomManagement(ME)
  roomManagement.members.set(ROOM, [
    member(ME, 'quillon'),
    member(PEER, 'vexmira')
  ])
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    presence: new InMemoryPresence(),
    directory: new InMemoryDirectory({ contacts: [VEXMIRA] })
  })
  renderWithTheme(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
        <I18nProvider lang="en">{withToasts(ui)}</I18nProvider>
      </ChatAppProvider>
    </QueryClientProvider>
  )
  // Every read of the fakes answered: what is not on screen by then never is
  for (let tick = 0; tick < 6; tick += 1) {
    await act(() => new Promise(resolve => setTimeout(resolve, 0)))
  }
}

const close = (): void => undefined

/** Each screen or dialog, and a control it shows once it is drawn. */
const SCREENS: [string, () => ReactElement, () => unknown][] = [
  [
    'Activity',
    () => <ActivityScreen />,
    () => screen.getByRole('heading', { level: 1 })
  ],
  ['Contacts', () => <ContactsScreen />, () => screen.getByText('vexmira')],
  ['Create', () => <CreatePage />, () => screen.getAllByText('vexmira')],
  [
    'a thread',
    () => (
      <ThreadPanel
        roomId={ROOM}
        threadId="$root"
        onToggleExpanded={close}
        onToggleFolded={close}
        onClose={close}
        onOpenProfile={close}
        onOpenRoom={close}
      />
    ),
    // The window and its composer; its messages need a thread timeline the
    // fakes do not serve here
    () => screen.getByRole('button', { name: 'chat.expandThread' })
  ],
  [
    'the forward dialog',
    () => (
      <MessageDialogs
        roomId={ROOM}
        dialog={{ kind: 'forward', message: ROOT }}
        onClose={close}
        onDone={close}
        onFailed={close}
      />
    ),
    () => screen.getByRole('dialog')
  ],
  [
    'the report dialog',
    () => (
      <MessageDialogs
        roomId={ROOM}
        dialog={{ kind: 'report', message: ROOT }}
        onClose={close}
        onDone={close}
        onFailed={close}
      />
    ),
    () => screen.getByRole('dialog')
  ],
  [
    'the poll dialog',
    () => <PollDialog roomId={ROOM} onClose={close} onFailed={close} />,
    () => screen.getByRole('dialog')
  ],
  [
    'the status dialog',
    () => <StatusDialog onClose={close} />,
    () => screen.getByRole('dialog')
  ],
  [
    'the add members dialog',
    () => (
      <AddMembersDialog
        roomId={ROOM}
        memberIds={new Set([ME])}
        onClose={close}
        onInvited={close}
      />
    ),
    () => screen.getByRole('dialog')
  ],
  [
    'the first-run personalisation dialog',
    () => <PersonalizeDialog />,
    () => screen.getByRole('dialog')
  ],
  [
    'the add account dialog',
    () => <AddAccountDialog onClose={close} />,
    () => screen.getByRole('dialog')
  ]
]

describe('the controls of the screens and dialogs', () => {
  it.each(SCREENS)(
    'every control of %s has its own static test id',
    async (_name, ui, shown) => {
      await renderScreen(ui())

      // Drawn, or the check below would prove nothing
      expect(shown()).toBeTruthy()
      expect(controlsWithoutOwnId(document.body)).toEqual([])
    }
  )

  it.each(SCREENS)(
    'no test id of %s names a person or a room',
    async (_name, ui, shown) => {
      await renderScreen(ui())

      expect(shown()).toBeTruthy()
      expect(idsNamingPeople(document.body, PRIVATE)).toEqual([])
    }
  )

  it.each(['group', 'feed', 'space', 'broadcast'])(
    'every control of Create « %s » has its own static test id',
    async kind => {
      await renderScreen(
        <CreateRoomScreen
          kind={kind}
          labels={{ start: 'start', main: 'main', end: 'end' }}
        />
      )

      expect(screen.getAllByRole('button').length).toBeGreaterThan(0)
      expect(controlsWithoutOwnId(document.body)).toEqual([])
    }
  )
})
