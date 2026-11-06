/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, waitFor } from '@testing-library/react'
import { type ReactElement } from 'react'

import { type Message } from '@/domain/message'
import { aMessage } from '@/test/builders'
import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { ThreadConversation } from './ThreadConversation'
import { chatKeys } from './queries'

const mockThread = jest.fn<Promise<Message[]>, []>().mockResolvedValue([])
const mockReadOnScreen = jest
  .fn<Promise<{ ok: boolean }>, unknown[]>()
  .mockResolvedValue({ ok: true })

// react-router 8 is ES modules only, which Jest cannot run as CommonJS
let mockAddress = ''
let mockLocation = { key: 'k' }
let mockNavigationType = 'POP'
jest.mock('react-router', () => ({
  useLocation: () => mockLocation,
  useNavigationType: () => mockNavigationType,
  NavigationType: { Replace: 'REPLACE' },
  useSearchParams: () => [new URLSearchParams(mockAddress)]
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: {
      threads: { fetchThreadMessages: () => mockThread() },
      rooms: {
        fetchRoomList: () => Promise.resolve([]),
        readOnScreen: (...args: unknown[]) => mockReadOnScreen(...args)
      }
    },
    accountKey: 'account'
  })
}))
jest.mock('./RoomScribeSection', () => ({ useOffersScribe: () => false }))
jest.mock('./useCommandSuggestions', () => ({
  useCommandSuggestions: () => ({ commands: [] })
}))
jest.mock('./useMessageActions', () => ({
  useMessageActions: () => ({
    selection: { ids: null },
    composer: { clearDraft: () => undefined },
    dialog: null
  })
}))
jest.mock('./useConversationUploads', () => ({
  useConversationUploads: () => ({
    attachments: { outgoing: null },
    progress: null,
    dialogs: null,
    onDropFiles: () => undefined
  })
}))
jest.mock('./MessageRun', () => ({ MessageRun: () => null }))
const mockComposer = jest.fn((_props: { focusKey?: string }) => null)
jest.mock('./ConversationComposer', () => ({
  ConversationComposer: (props: { focusKey?: string }) => mockComposer(props)
}))

const renderThread = (): void => {
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <ThreadConversation
        roomId="!room"
        threadId="$root"
        problem={null}
        onProblem={() => undefined}
        onOpenProfile={() => undefined}
        focusKey="$root"
      />
    </QueryClientProvider>
  )
}

describe('ThreadConversation', () => {
  // jsdom lays nothing out
  beforeAll(() => {
    globalThis.ResizeObserver = class {
      observe = jest.fn()
      unobserve = jest.fn()
      disconnect = jest.fn()
    }
  })

  it('reads what its window shows, its root left to the main timeline', async () => {
    jest
      .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
      .mockReturnValue(400)
    document.elementFromPoint = () => null
    jest.spyOn(document, 'hasFocus').mockReturnValue(true)
    mockReadOnScreen.mockResolvedValue({ ok: true })
    mockThread.mockResolvedValue([
      aMessage({ id: '$root', isOwn: false }),
      aMessage({ id: '$reply', isOwn: false })
    ])
    renderThread()

    await waitFor(
      () => {
        expect(mockReadOnScreen).toHaveBeenCalledWith(
          '!room',
          expect.objectContaining({ threadId: '$root', orderedIds: ['$reply'] })
        )
      },
      { timeout: 2000 }
    )
    jest.restoreAllMocks()
  })

  it('hands its focus key to the reply field (D509)', () => {
    renderThread()

    expect(mockComposer).toHaveBeenLastCalledWith(
      expect.objectContaining({ focusKey: '$root' })
    )
  })

  it('brings the thread down for a reply of the user only, never for a change to the last one', async () => {
    const root = aMessage({ id: '$root' })
    const mine = aMessage({ id: '$mine', isOwn: true })
    mockThread.mockResolvedValue([root, mine])
    const client = new QueryClient()
    const { getByRole } = renderWithTheme(
      <QueryClientProvider client={client}>
        <ThreadConversation
          roomId="!room"
          threadId="$root"
          problem={null}
          onProblem={() => undefined}
          onOpenProfile={() => undefined}
        />
      </QueryClientProvider>
    )
    const list = getByRole('log', { name: 'chat.threadTimeline' })
    let top = 0
    Object.defineProperty(list, 'scrollHeight', { value: 1000 })
    Object.defineProperty(list, 'clientHeight', { value: 400 })
    Object.defineProperty(list, 'scrollTop', {
      get: () => top,
      set: (value: number) => {
        top = value
      }
    })
    const replies = async (messages: Message[]): Promise<void> => {
      mockThread.mockResolvedValue(messages)
      await act(() =>
        client.invalidateQueries({
          queryKey: chatKeys.thread('account', '!room', '$root')
        })
      )
      // The query tells the screen on the next task
      await act(
        () =>
          new Promise(resolve => {
            setTimeout(resolve, 0)
          })
      )
    }
    await waitFor(() => {
      expect(top).toBe(1000)
    })

    // The reader goes up to read
    top = 0
    fireEvent.scroll(list)
    // A reaction on their own last reply, or its edit: they stay there
    await replies([root, aMessage({ id: '$mine', isOwn: true, text: 'hi!' })])
    expect(top).toBe(0)
    // A reply of someone else: they stay there too
    await replies([root, mine, aMessage({ id: '$theirs' })])
    expect(top).toBe(0)

    // Their own reply brings them down
    await replies([
      root,
      mine,
      aMessage({ id: '$theirs' }),
      aMessage({ id: '$again', isOwn: true })
    ])
    expect(top).toBe(1000)
  })

  it('scrolls to a linked reply again on a press, not on a write that replaces the address', async () => {
    mockThread.mockResolvedValue([])
    const reply = document.createElement('div')
    reply.id = 'message-$reply'
    const scrolled = jest.fn()
    reply.scrollIntoView = scrolled
    document.body.append(reply)
    mockAddress = 'thread=$root&event=$reply'
    const client = new QueryClient()
    const conversation = (): ReactElement => (
      <QueryClientProvider client={client}>
        <ThreadConversation
          roomId="!room"
          threadId="$root"
          problem={null}
          onProblem={() => undefined}
          onOpenProfile={() => undefined}
          focusKey="$root"
        />
      </QueryClientProvider>
    )
    const { rerender } = renderWithTheme(conversation())
    await waitFor(() => {
      expect(scrolled).toHaveBeenCalledTimes(1)
    })

    mockLocation = { key: 'replaced' }
    mockNavigationType = 'REPLACE'
    rerender(themed(conversation()))
    expect(scrolled).toHaveBeenCalledTimes(1)

    mockLocation = { key: 'pressed' }
    mockNavigationType = 'PUSH'
    rerender(themed(conversation()))
    expect(scrolled).toHaveBeenCalledTimes(2)

    mockAddress = ''
    mockLocation = { key: 'k' }
    mockNavigationType = 'POP'
    reply.remove()
  })
})
