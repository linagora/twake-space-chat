/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type RoomInfo } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'

import { InfoPanel } from './InfoPanel'
import { ChatAppProvider } from './chatAppContext'

// The pane of every pin, opened by « See all » of the pinned banner
// (ui-auditor, 2026-11-28): the user never opened « Group info », so its
// back arrow closes the pane and gives back the conversation, it does not
// land on a Group info they never asked for.

// react-router ships as ES modules only
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/', search: '', state: null, key: 'k' }),
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useMatch: () => null,
  useParams: () => ({}),
  useNavigationType: () => 'POP',
  NavigationType: { Replace: 'REPLACE', Pop: 'POP', Push: 'PUSH' }
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ME = '@me:test'
const ROOM = '!room:test'

const info: RoomInfo = {
  roomId: ROOM,
  name: 'Announcements',
  avatarUrl: null,
  memberCount: 3,
  description: null,
  shareAlias: null,
  notificationLevel: 'all'
}

function renderPinsPane(): { onClose: jest.Mock } {
  stubMediaBrowser()
  const pinned = [aMessage({ id: '$a', text: 'Pin a' })]
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, name: 'Announcements' })],
    infos: [info],
    messages: { [ROOM]: pinned }
  })
  repository.syncState = 'ready'
  repository.pinnedIds.set(ROOM, ['$a'])
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(ME),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  const onClose = jest.fn()
  renderWithTheme(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
        <InfoPanel roomId={ROOM} startsWithPins onClose={onClose} />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return { onClose }
}

describe('InfoPanel opened on the pins', () => {
  it('closes the pane on its back arrow, back to the conversation', async () => {
    const { onClose } = renderPinsPane()

    await screen.findByTestId('pinned-view')
    fireEvent.click(screen.getByRole('button', { name: 'common.back' }))

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('does not show the Group info the user never opened', async () => {
    renderPinsPane()

    await screen.findByTestId('pinned-view')
    fireEvent.click(screen.getByRole('button', { name: 'common.back' }))

    // The tiles of the Group info (Search) never show
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(screen.queryByTestId('info-search')).toBeNull()
  })
})
