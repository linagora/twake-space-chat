/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { renderWithTheme } from '@/test/renderWithTheme'

import { ThreadConversation } from './ThreadConversation'

// react-router 8 is ES modules only, which Jest cannot run as CommonJS
jest.mock('react-router', () => ({
  useLocation: () => ({ key: 'k' }),
  useSearchParams: () => [new URLSearchParams()]
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: {
      threads: { fetchThreadMessages: () => Promise.resolve([]) },
      rooms: {
        fetchRoomList: () => Promise.resolve([]),
        readOnScreen: () => Promise.resolve({ ok: true })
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
})
