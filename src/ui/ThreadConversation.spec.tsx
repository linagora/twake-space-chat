/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { type ReactElement } from 'react'

import { type Message } from '@/domain/message'
import { aMessage } from '@/test/builders'
import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { ThreadConversation } from './ThreadConversation'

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
let mockIsEditing = false
const mockAttach = jest.fn()
jest.mock('./useMessageActions', () => ({
  useMessageActions: () => ({
    selection: { ids: null },
    composer: { clearDraft: () => undefined, isEditing: mockIsEditing },
    dialog: null
  })
}))
jest.mock('./useConversationUploads', () => ({
  useConversationUploads: () => ({
    attachments: { outgoing: null },
    progress: null,
    dialogs: null,
    attach: mockAttach,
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

  // Bug of 2026-11-25 (unread not cleared): the thread pins itself down
  // (848), its replies come and it goes down to them (909), the last one
  // grows 61 px before the one scroll event. The move is the thread's, not
  // the reader's: it goes through the Timeline (moveToBottom), which keeps
  // the reader at the bottom
  it('keeps the reader at the bottom when its replies grow before the scroll event of its move down to them', async () => {
    let resized = (): void => undefined
    const stub = globalThis.ResizeObserver
    globalThis.ResizeObserver = class {
      constructor(callback: ResizeObserverCallback) {
        resized = () => {
          callback([], this)
        }
      }
      observe = jest.fn()
      unobserve = jest.fn()
      disconnect = jest.fn()
    }
    document.elementFromPoint = () => null
    const replies = Promise.withResolvers<Message[]>()
    mockThread.mockReturnValueOnce(replies.promise)
    renderThread()
    const list = screen.getByRole('log', { name: 'chat.threadTimeline' })
    const size = { scrollHeight: 1511, clientHeight: 663, scrollTop: 0 }
    for (const key of ['scrollHeight', 'clientHeight'] as const) {
      Object.defineProperty(list, key, { get: () => size[key] })
    }
    Object.defineProperty(list, 'scrollTop', {
      get: () => size.scrollTop,
      set: (value: number) => {
        size.scrollTop = Math.max(
          0,
          Math.min(value, size.scrollHeight - size.clientHeight)
        )
      }
    })
    resized()
    expect(size.scrollTop).toBe(848)

    size.scrollHeight = 1572
    replies.resolve([
      aMessage({ id: '$root', isOwn: false }),
      aMessage({ id: '$reply', isOwn: false })
    ])
    await waitFor(() => {
      expect(size.scrollTop).toBe(909)
    })
    size.scrollHeight = 1633
    fireEvent.scroll(list)

    expect(size.scrollTop).toBe(1633 - 663)
    globalThis.ResizeObserver = stub
  })

  describe('a file dragged over the thread (D93, D737)', () => {
    const photo = new File(['x'], 'shot.png', { type: 'image/png' })
    const dragged = { dataTransfer: { types: ['Files'], files: [photo] } }
    const veilShown = (): boolean =>
      getComputedStyle(screen.getByTestId('drop-overlay')).visibility ===
      'visible'

    afterEach(() => {
      mockIsEditing = false
      mockAttach.mockClear()
    })

    it('shows the veil and attaches the dropped file when a reply is being written', () => {
      renderThread()

      fireEvent.dragEnter(screen.getByTestId('drop-zone'), dragged)
      expect(veilShown()).toBe(true)
      fireEvent.drop(screen.getByTestId('drop-zone'), dragged)

      expect(mockAttach).toHaveBeenCalledWith([photo])
    })

    it('shows no veil and attaches nothing while a message is being edited', () => {
      mockIsEditing = true
      renderThread()

      fireEvent.dragEnter(screen.getByTestId('drop-zone'), dragged)
      expect(veilShown()).toBe(false)
      fireEvent.drop(screen.getByTestId('drop-zone'), dragged)

      expect(mockAttach).not.toHaveBeenCalled()
    })
  })
})
