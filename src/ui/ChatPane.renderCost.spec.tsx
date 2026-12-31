/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { useState, type ReactElement } from 'react'
import {
  MemoryRouter,
  Route,
  Routes,
  useNavigate,
  type NavigateFunction
} from 'react-router'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type Attachment } from '@/domain/attachment'
import { type Message } from '@/domain/message'
import type * as MessageBubbleModule from '@/ds/MessageBubble/MessageBubble'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { ChatPane } from './ChatPane'
import { LiveUpdates } from './LiveUpdates'
import { ChatAppProvider } from './chatAppContext'

const mockDrawn: string[] = []
jest.mock('@/ds/MessageBubble/MessageBubble', () => {
  const actual = jest.requireActual<typeof MessageBubbleModule>(
    '@/ds/MessageBubble/MessageBubble'
  )
  return {
    ...actual,
    MessageBubble: (props: MessageBubbleModule.MessageBubbleProps) => {
      mockDrawn.push(props.anchorId ?? 'album')
      return <actual.MessageBubble {...props} />
    }
  }
})

const ME = '@me:test'
const ROOM = '!room:test'

const said = (n: number, more: Partial<Message> = {}): Message =>
  aMessage({
    id: `$${String(n)}`,
    senderId: '@bob:test',
    senderName: 'Bob',
    text: `message ${String(n)}`,
    sentAt: 1_000_000 + n * 1000,
    ...more
  })

const picture: Attachment = {
  kind: 'image',
  name: 'photo.jpg',
  mimeType: 'image/jpeg',
  size: 10,
  duration: null,
  dimensions: { width: 100, height: 100 },
  isEncrypted: false
}

let navigate: NavigateFunction = () => undefined
function ReadNavigate(): null {
  navigate = useNavigate()
  return null
}

const nothing = (): void => undefined

// As RoomsScreen: `Routes` renders again with the screen that holds it.
let drawScreenAgain = nothing
function Screen(): ReactElement {
  const [, setCount] = useState(0)
  drawScreenAgain = () => {
    setCount(count => count + 1)
  }
  return (
    <Routes>
      <Route
        path="*"
        element={
          <ChatPane
            roomId={ROOM}
            isInfoOpen={false}
            onToggleInfo={nothing}
            onSearch={nothing}
            onOpenThread={nothing}
            onOpenProfile={nothing}
            focusEventId={null}
            isListFolded={false}
            onToggleList={nothing}
            isEmbedded={false}
          />
        }
      />
    </Routes>
  )
}

const wait = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 300))
  })

async function renderRoom(
  messages: Message[],
  olderPages: Message[][] = []
): Promise<InMemoryChatRepository> {
  stubMediaBrowser()
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, name: 'Team' })],
    infos: [
      {
        roomId: ROOM,
        name: 'Team',
        avatarUrl: null,
        memberCount: 2,
        description: null,
        shareAlias: null,
        notificationLevel: 'all'
      }
    ],
    messages: { [ROOM]: messages },
    olderPages: { [ROOM]: olderPages }
  })
  repository.syncState = 'ready'
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(ME),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  })
  renderWithTheme(
    <QueryClientProvider client={client}>
      <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
        <I18nProvider lang="en">
          <MemoryRouter>
            <LiveUpdates />
            <ReadNavigate />
            {withToasts(<Screen />)}
          </MemoryRouter>
        </I18nProvider>
      </ChatAppProvider>
    </QueryClientProvider>
  )
  await screen.findByText(messages.at(-1)?.text ?? '')
  await wait()
  await waitFor(() => {
    expect(client.isFetching()).toBe(0)
  })
  mockDrawn.length = 0
  return repository
}

const FIVE = [1, 2, 3, 4, 5].map(n => said(n))

const loadOlder = (): void => {
  fireEvent.click(screen.getByRole('button', { name: /earlier messages/i }))
}

describe('ChatPane: a change draws the bubbles it changes, no other', () => {
  it('draws the messages of an older page and the first one of before', async () => {
    await renderRoom(FIVE, [[said(-2), said(-1)]])

    loadOlder()
    await screen.findByText('message -2')

    expect(new Set(mockDrawn)).toEqual(
      new Set(['message-$-2', 'message-$-1', 'message-$1'])
    )
  })

  it('draws no bubble when the address changes', async () => {
    await renderRoom(FIVE)

    await act(async () => {
      await navigate('/?info=1')
    })

    expect(mockDrawn).toEqual([])
  })

  it('draws no bubble when the screen around the room draws', async () => {
    await renderRoom(FIVE)

    act(() => {
      drawScreenAgain()
    })

    expect(mockDrawn).toEqual([])
  })

  it('draws no bubble for a change of another room', async () => {
    const repository = await renderRoom(FIVE)

    act(() => {
      repository.notifyChange([{ kind: 'timeline', roomId: '!other:test' }])
    })
    await wait()

    expect(mockDrawn).toEqual([])
  })

  it('leaves an album alone when an older page comes', async () => {
    await renderRoom(
      [
        said(1),
        said(2),
        said(3, { attachment: picture, text: '' }),
        said(4, { attachment: picture, text: '' }),
        said(5)
      ],
      [[said(-1)]]
    )

    loadOlder()
    await screen.findByText('message -1')

    expect(mockDrawn).not.toContain('album')
  })
})
