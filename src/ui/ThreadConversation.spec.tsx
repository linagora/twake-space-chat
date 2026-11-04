/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { waitFor } from '@testing-library/react'
import { type ReactElement } from 'react'

import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { ThreadConversation } from './ThreadConversation'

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
    app: { threads: { fetchThreadMessages: () => Promise.resolve([]) } },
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

describe('ThreadConversation', () => {
  // jsdom lays nothing out
  beforeAll(() => {
    globalThis.ResizeObserver = class {
      observe = jest.fn()
      unobserve = jest.fn()
      disconnect = jest.fn()
    }
  })

  it('hands its focus key to the reply field (D509)', () => {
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

    expect(mockComposer).toHaveBeenLastCalledWith(
      expect.objectContaining({ focusKey: '$root' })
    )
  })

  it('scrolls to a linked reply again on a press, not on a write that replaces the address', async () => {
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
