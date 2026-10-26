/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { type ReactElement, type ReactNode } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type ChatView } from '@/application/useCases/fetchChatView'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { ChatAppProvider } from './chatAppContext'
import { useTimelineHistory } from './useTimelineHistory'

// react-router ships as ES modules only
jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), jest.fn()],
  useLocation: () => ({ pathname: '/', search: '', state: null })
}))

const app = createChatApp({
  ...chatPorts(new InMemoryChatRepository({})),
  roomManagement: new InMemoryRoomManagement(),
  encryption: new InMemoryEncryption({ validKey: 'k' }),
  verification: new InMemoryEncryption({ validKey: 'k' }),
  analytics: new InMemoryAnalytics()
})

// The hook reads the messages and the flag only
// eslint-disable-next-line no-restricted-syntax
const view = { messages: [], hasOlderMessages: true } as unknown as ChatView

function scrollerOf(
  scrollHeight: number,
  clientHeight: number
): { current: HTMLDivElement } {
  const element = document.createElement('div')
  Object.defineProperty(element, 'scrollHeight', { value: scrollHeight })
  Object.defineProperty(element, 'clientHeight', { value: clientHeight })
  return { current: element }
}

function render(scroller: { current: HTMLDivElement }): void {
  const wrapper = ({ children }: { children: ReactNode }): ReactElement => (
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:x' }}>
        {children}
      </ChatAppProvider>
    </QueryClientProvider>
  )
  renderHook(
    () =>
      useTimelineHistory({
        roomId: '!r:x',
        view,
        focusEventId: null,
        scroller
      }),
    { wrapper }
  )
}

describe('useTimelineHistory', () => {
  it('loads an older page on a wheel turn at the very top (#695)', async () => {
    const load = jest
      .spyOn(app.messages, 'loadOlderMessages')
      .mockResolvedValue(undefined as never)
    const scroller = scrollerOf(1000, 500)
    render(scroller)
    expect(load).not.toHaveBeenCalled()
    // The timeline opens at the bottom: the reader went up to the very top
    scroller.current.scrollTop = 0
    act(() => {
      scroller.current.dispatchEvent(new Event('wheel'))
    })
    await waitFor(() => {
      expect(load).toHaveBeenCalledTimes(1)
    })
  })

  it('loads an older page when the first page does not fill the timeline (#695)', async () => {
    const load = jest
      .spyOn(app.messages, 'loadOlderMessages')
      .mockResolvedValue(undefined as never)
    render(scrollerOf(500, 500))
    await waitFor(() => {
      expect(load).toHaveBeenCalledTimes(1)
    })
  })
})
