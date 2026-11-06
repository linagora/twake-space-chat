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
const mockSetSearchParams = jest.fn<
  undefined,
  [(params: URLSearchParams) => URLSearchParams, { replace: boolean }]
>()
let mockAddress = ''
let mockNavigationType = 'POP'
const mockLocation = { pathname: '/', search: '', state: null, key: 'k1' }
jest.mock('react-router', () => ({
  useSearchParams: () => [
    new URLSearchParams(mockAddress),
    mockSetSearchParams
  ],
  useLocation: () => mockLocation,
  useNavigationType: () => mockNavigationType,
  NavigationType: { Replace: 'REPLACE' }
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

function render(
  scroller: { current: HTMLDivElement },
  shown: ChatView = view
): { current: ReturnType<typeof useTimelineHistory> } {
  const wrapper = ({ children }: { children: ReactNode }): ReactElement => (
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:x' }}>
        {children}
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return renderHook(
    () =>
      useTimelineHistory({
        roomId: '!r:x',
        view: shown,
        focusEventId: null,
        scroller
      }),
    { wrapper }
  ).result
}

/**
 * A view far back around `anchorEventId` (null: none), newer messages below
 * it unless `hasNewerMessages` is false, nothing older to read.
 */
function renderFarBack(
  scroller: { current: HTMLDivElement },
  {
    anchorEventId,
    hasNewerMessages = true,
    isJumping = false
  }: {
    anchorEventId: string | null
    hasNewerMessages?: boolean
    isJumping?: boolean
  }
): void {
  // The hook reads the messages and the flags only
  // eslint-disable-next-line no-restricted-syntax
  const farBack = {
    messages: [{ id: '$far' }],
    hasOlderMessages: false,
    hasNewerMessages
  } as unknown as ChatView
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
        view: farBack,
        focusEventId: null,
        anchorEventId,
        isJumping,
        onAnchor: () => undefined,
        scroller
      }),
    { wrapper }
  )
}

/**
 * The pages below, counted; each comes a moment later, as from the worker,
 * and `onPage` runs as it comes.
 */
function newerPages(onPage: () => void = () => undefined): jest.SpyInstance {
  return jest.spyOn(app.messages, 'loadNewerMessages').mockImplementation(
    () =>
      new Promise(resolve => {
        setTimeout(() => {
          onPage()
          resolve(undefined as never)
        }, 5)
      })
  )
}

/** Time for a page asked to come, and for the next one to be asked. */
const pageArrived = (): Promise<void> =>
  act(() => new Promise<void>(resolve => setTimeout(resolve, 50)))

describe('useTimelineHistory', () => {
  it('waits for the count of the room before it opens: at the first unread', () => {
    const element = scrollerOf(1000, 400).current
    const target = document.body.appendChild(document.createElement('div'))
    target.id = 'message-$new'
    jest.spyOn(target, 'getBoundingClientRect').mockReturnValue({
      top: -300
    } as DOMRect)
    jest.spyOn(element, 'getBoundingClientRect').mockReturnValue({
      top: 0
    } as DOMRect)
    // The hook reads the ids of the messages only
    // eslint-disable-next-line no-restricted-syntax
    const withMessages = {
      ...view,
      messages: [{ id: '$old' }, { id: '$new' }]
    } as unknown as ChatView
    const wrapper = ({ children }: { children: ReactNode }): ReactElement => (
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:x' }}>
          {children}
        </ChatAppProvider>
      </QueryClientProvider>
    )
    const { rerender } = renderHook(
      ({ firstUnreadId }: { firstUnreadId: string | null }) =>
        useTimelineHistory({
          roomId: '!r:x',
          view: withMessages,
          focusEventId: null,
          firstUnreadId,
          isUnreadKnown: firstUnreadId !== null,
          scroller: { current: element }
        }),
      { wrapper, initialProps: { firstUnreadId: null as string | null } }
    )
    const atBottom = element.scrollTop

    rerender({ firstUnreadId: '$new' })

    expect(element.scrollTop).toBe(atBottom - 300)
    target.remove()
  })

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

  // After a jump to a message far back (Clément, 2026-11-06)
  it('offers the way down while the messages shown stop short of the latest', () => {
    // The hook reads the messages and the flags only
    // eslint-disable-next-line no-restricted-syntax
    const farBack = {
      messages: [{ id: 'far' }],
      hasOlderMessages: true,
      hasNewerMessages: true
    } as unknown as ChatView

    const history = render(scrollerOf(1000, 400), farBack)

    // At the bottom of what is shown, still away from the latest
    expect(history.current.isAway).toBe(true)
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

  // The pages below a message far back (Clément, 2026-11-06)
  it('asks for the page below by itself when a view far back does not fill the timeline', async () => {
    const load = newerPages()
    renderFarBack(scrollerOf(500, 500), { anchorEventId: '$far' })
    await waitFor(() => {
      expect(load).toHaveBeenCalledWith('!r:x', '$far')
    })
  })

  it('asks for the next page below while a view far back still does not fill the timeline', async () => {
    const load = newerPages()
    renderFarBack(scrollerOf(500, 500), { anchorEventId: '$far' })
    await pageArrived()
    expect(load.mock.calls.length).toBeGreaterThanOrEqual(2)
  })

  it('stops asking for pages below once a view far back fills the timeline', async () => {
    let height = 500
    const element = document.createElement('div')
    Object.defineProperty(element, 'scrollHeight', { get: () => height })
    Object.defineProperty(element, 'clientHeight', { value: 500 })
    const load = newerPages(() => {
      height = 1000
    })
    renderFarBack({ current: element }, { anchorEventId: '$far' })
    await pageArrived()
    expect(load).toHaveBeenCalledTimes(1)
  })

  // Without a shared worker the page runs the client: a page it holds
  // answers at once (Clément, 2026-11-06)
  it('keeps asking for pages below until a view far back fills the timeline, even when each page comes at once', async () => {
    let pagesIn = 0
    const element = document.createElement('div')
    // Two pages below fill the timeline
    Object.defineProperty(element, 'scrollHeight', {
      get: () => (pagesIn >= 2 ? 1000 : 500)
    })
    Object.defineProperty(element, 'clientHeight', { value: 500 })
    const load = jest
      .spyOn(app.messages, 'loadNewerMessages')
      .mockImplementation(() => {
        pagesIn += 1
        return Promise.resolve(undefined as never)
      })
    renderFarBack({ current: element }, { anchorEventId: '$far' })
    await pageArrived()
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('asks for no page below once a view far back meets the latest messages', async () => {
    const load = newerPages()
    renderFarBack(scrollerOf(500, 500), {
      anchorEventId: '$far',
      hasNewerMessages: false
    })
    await pageArrived()
    expect(load).not.toHaveBeenCalled()
  })

  it('asks for no page below without a message far back', async () => {
    const load = newerPages()
    renderFarBack(scrollerOf(500, 500), { anchorEventId: null })
    await pageArrived()
    expect(load).not.toHaveBeenCalled()
  })

  it('asks for no page below a new message far back before its view comes', async () => {
    const load = newerPages()
    // The previous view far back still shows, the new one is on its way
    renderFarBack(scrollerOf(500, 500), {
      anchorEventId: '$next',
      isJumping: true
    })
    await pageArrived()
    expect(load).not.toHaveBeenCalled()
  })

  describe('a search result left in the address', () => {
    const FOUND_TOP = 40
    const BOTTOM = 1000

    /** A list of a few messages, its reader on the message of `?event=`. */
    function openOnFound(hasOlderMessages = true): {
      scroller: { current: HTMLDivElement }
      history: { current: ReturnType<typeof useTimelineHistory> }
      setFocus: (focusEventId: string | null) => void
    } {
      const scroller = scrollerOf(BOTTOM, 500)
      document.body.replaceChildren()
      const found = document.createElement('div')
      found.id = 'message-found'
      found.scrollIntoView = () => {
        scroller.current.scrollTop = FOUND_TOP
      }
      document.body.append(found)
      // The hook reads the messages and the flag only
      // eslint-disable-next-line no-restricted-syntax
      const opened = {
        messages: [{ id: 'found' }, { id: 'last' }],
        hasOlderMessages
      } as unknown as ChatView
      const wrapper = ({ children }: { children: ReactNode }): ReactElement => (
        <QueryClientProvider client={new QueryClient()}>
          <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:x' }}>
            {children}
          </ChatAppProvider>
        </QueryClientProvider>
      )
      const initialProps: { focusEventId: string | null } = {
        focusEventId: 'found'
      }
      const { result, rerender } = renderHook(
        ({ focusEventId }) =>
          useTimelineHistory({
            roomId: '!r:x',
            view: opened,
            focusEventId,
            scroller
          }),
        { wrapper, initialProps }
      )
      expect(scroller.current.scrollTop).toBe(FOUND_TOP)
      return {
        scroller,
        history: result,
        setFocus: focusEventId => {
          rerender({ focusEventId })
        }
      }
    }

    /** The next page of history comes when the test says so. */
    function holdNextPage(): {
      load: jest.SpyInstance
      finish: () => void
    } {
      const page = Promise.withResolvers<never>()
      const load = jest
        .spyOn(app.messages, 'loadOlderMessages')
        .mockClear()
        .mockReturnValue(page.promise)
      return {
        load,
        finish: () => {
          page.resolve(undefined as never)
        }
      }
    }

    const nextFrame = (): Promise<void> =>
      new Promise(resolve => {
        requestAnimationFrame(() => {
          resolve()
        })
      })

    it('leaves a reader sent to the bottom there when a page of history arrives', async () => {
      const { load, finish } = holdNextPage()
      const { scroller, history } = openOnFound()
      // The reader went up, which asks for a page, and pressed the arrow
      scroller.current.scrollTop = 0
      act(() => {
        scroller.current.dispatchEvent(new Event('wheel'))
      })
      await waitFor(() => {
        expect(load).toHaveBeenCalled()
      })
      act(() => {
        history.current.stickToBottom()
      })
      await act(async () => {
        finish()
        await nextFrame()
        await nextFrame()
      })
      expect(scroller.current.scrollTop).toBe(BOTTOM)
    })

    // A message far back is reached by a jump to it, never by paging the
    // latest messages back to it (Clément, 2026-11-06)
    it('reads no page of history back to a message not loaded', async () => {
      const { load } = holdNextPage()
      const { setFocus } = openOnFound()

      setFocus('older')
      await act(async () => {
        await nextFrame()
        await nextFrame()
      })

      expect(load).not.toHaveBeenCalled()
    })

    it('leaves a reader who asks for the bottom there while a link is reached', async () => {
      const { scroller, history, setFocus } = openOnFound()
      setFocus('older')
      act(() => {
        history.current.stickToBottom()
      })
      await act(async () => {
        await nextFrame()
        await nextFrame()
      })
      expect(scroller.current.scrollTop).toBe(BOTTOM)
    })

    it('keeps a search in the address once its message is shown', () => {
      mockSetSearchParams.mockClear()
      mockAddress = 'q=hello&event=found'
      openOnFound(false)
      mockAddress = ''
      // No navigation at all: a new one would count as a new link
      expect(mockSetSearchParams).not.toHaveBeenCalled()
    })

    it('takes a link out of the address once its message is shown', () => {
      mockSetSearchParams.mockClear()
      mockAddress = 'event=found'
      openOnFound(false)
      mockAddress = ''
      const call = mockSetSearchParams.mock.calls.at(0)
      // So that Back does not repeat the jump
      expect(call?.[1]).toEqual({ replace: true })
      expect(call?.[0](new URLSearchParams('event=found')).has('event')).toBe(
        false
      )
    })

    it('does not go back to the message when the page it asked for arrives', async () => {
      const { finish } = holdNextPage()
      const { scroller } = openOnFound()
      // The reader goes on reading, up to the next page, and below it
      scroller.current.scrollTop = 0
      act(() => {
        scroller.current.dispatchEvent(new Event('wheel'))
      })
      const place = 300
      scroller.current.scrollTop = place
      const found = document.getElementById('message-found')
      const shown = jest.fn()
      if (found) found.scrollIntoView = shown
      await act(async () => {
        finish()
        await nextFrame()
      })
      expect(shown).not.toHaveBeenCalled()
    })

    it('goes back to the message when Back restores its address', () => {
      const { scroller, history, setFocus } = openOnFound(false)
      act(() => {
        history.current.stickToBottom()
      })
      // The bar closed, then Back: the same location comes again
      setFocus(null)
      setFocus('found')
      expect(scroller.current.scrollTop).toBe(FOUND_TOP)
    })

    it('takes out of the address a link the reader left for the bottom', () => {
      holdNextPage()
      const { history, setFocus } = openOnFound()
      setFocus('older')
      mockSetSearchParams.mockClear()
      act(() => {
        history.current.stickToBottom()
      })
      const call = mockSetSearchParams.mock.calls.at(0)
      expect(call?.[0](new URLSearchParams('event=older')).has('event')).toBe(
        false
      )
    })

    it('leaves the reader at the bottom when another write replaces the address', () => {
      const { scroller, history, setFocus } = openOnFound(false)
      act(() => {
        history.current.stickToBottom()
      })
      // A call asked for: `call=start` joins the search in the address
      mockLocation.key = 'k3'
      mockNavigationType = 'REPLACE'
      setFocus('found')
      mockLocation.key = 'k1'
      mockNavigationType = 'POP'
      expect(scroller.current.scrollTop).toBe(BOTTOM)
    })

    it('goes back to the message when it is linked again', () => {
      const { scroller, history, setFocus } = openOnFound(false)
      act(() => {
        history.current.stickToBottom()
      })
      expect(scroller.current.scrollTop).toBe(BOTTOM)
      setFocus('found')
      mockLocation.key = 'k2'
      setFocus('found')
      mockLocation.key = 'k1'
      expect(scroller.current.scrollTop).toBe(FOUND_TOP)
    })
  })
})
