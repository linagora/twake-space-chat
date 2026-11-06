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

  it('loads an older page when the first page does not fill the timeline (#695)', async () => {
    const load = jest
      .spyOn(app.messages, 'loadOlderMessages')
      .mockResolvedValue(undefined as never)
    render(scrollerOf(500, 500))
    await waitFor(() => {
      expect(load).toHaveBeenCalledTimes(1)
    })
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

    it('gives up reading back to a message when the reader asks for the bottom', async () => {
      const { load, finish } = holdNextPage()
      const { scroller, history, setFocus } = openOnFound()
      // A message not loaded yet: the history is read back to it
      setFocus('older')
      await waitFor(() => {
        expect(load).toHaveBeenCalledTimes(1)
      })
      act(() => {
        history.current.stickToBottom()
      })
      await act(async () => {
        finish()
        await nextFrame()
        await nextFrame()
      })
      expect(load).toHaveBeenCalledTimes(1)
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

    it('takes out of the address a link the reader left for the bottom', async () => {
      const { load } = holdNextPage()
      const { history, setFocus } = openOnFound()
      setFocus('older')
      await waitFor(() => {
        expect(load).toHaveBeenCalledTimes(1)
      })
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

  // Pins of the effects of the hook, before their dependencies change
  describe('what moves the reader, and only then', () => {
    // jsdom has none; the hook tells the scroll bar of the reader by it
    beforeAll(() => {
      if (!('PointerEvent' in globalThis)) {
        Object.assign(globalThis, { PointerEvent: class extends MouseEvent {} })
      }
    })
    const wrapper = ({ children }: { children: ReactNode }): ReactElement => (
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:x' }}>
          {children}
        </ChatAppProvider>
      </QueryClientProvider>
    )
    interface Props {
      view: ChatView | null | undefined
      focusEventId?: string | null
    }
    /** Each room its own: a room left keeps its place in memory. */
    function renderHistory(
      roomId: string,
      scroller: { current: HTMLDivElement },
      initialProps: Props
    ): {
      rerender: (props: Props) => void
      unmount: () => void
    } {
      const { rerender, unmount } = renderHook(
        ({ view: shown, focusEventId = null }: Props) =>
          useTimelineHistory({
            roomId,
            view: shown,
            focusEventId,
            firstUnreadId: '$new',
            scroller
          }),
        { wrapper, initialProps }
      )
      return { rerender, unmount }
    }
    const viewOf = (
      ids: readonly string[],
      hasOlderMessages = false
    ): ChatView =>
      // The hook reads the ids, the dates and the flag only
      // eslint-disable-next-line no-restricted-syntax
      ({
        messages: ids.map(id => ({ id, sentAt: 1 })),
        hasOlderMessages
      }) as unknown as ChatView
    /** `$new` unread, 300 px above the top of the list. */
    function anUnreadAbove(): {
      scroller: { current: HTMLDivElement }
      remove: () => void
    } {
      const scroller = scrollerOf(1000, 400)
      const target = document.body.appendChild(document.createElement('div'))
      target.id = 'message-$new'
      jest.spyOn(target, 'getBoundingClientRect').mockReturnValue({
        top: -300
      } as DOMRect)
      jest.spyOn(scroller.current, 'getBoundingClientRect').mockReturnValue({
        top: 0
      } as DOMRect)
      return {
        scroller,
        remove: () => {
          target.remove()
        }
      }
    }
    // A page comes on a later task, as through the worker of the client
    const pages = (): jest.SpyInstance =>
      jest.spyOn(app.messages, 'loadOlderMessages').mockImplementation(
        () =>
          new Promise(resolve => {
            setTimeout(() => {
              resolve(undefined as never)
            }, 5)
          })
      )

    it('opens at the first unread once the messages come, after the hook', () => {
      const { scroller, remove } = anUnreadAbove()
      const { rerender } = renderHistory('!late:x', scroller, {
        view: undefined
      })
      const atBottom = scroller.current.scrollTop

      rerender({ view: viewOf(['$old', '$new']) })

      expect(scroller.current.scrollTop).toBe(atBottom - 300)
      remove()
    })

    it('never takes the reader back to the first unread once it opened', () => {
      const { scroller, remove } = anUnreadAbove()
      const { rerender } = renderHistory('!once:x', scroller, {
        view: viewOf(['$old', '$new'])
      })
      // The reader moved on
      scroller.current.scrollTop = 123

      // A sync draws the same messages again, then a new one comes
      rerender({ view: viewOf(['$old', '$new']) })
      rerender({ view: viewOf(['$old', '$new', '$newer']) })

      expect(scroller.current.scrollTop).toBe(123)
      remove()
    })

    it('reads the history back page after page to a linked message, ten pages at most', async () => {
      const load = pages()
      renderHistory('!far:x', scrollerOf(1000, 400), {
        view: viewOf(['$a'], true),
        focusEventId: '$far'
      })

      await waitFor(() => {
        expect(load).toHaveBeenCalledTimes(10)
      })
      // Then it gives up
      await act(
        () =>
          new Promise(resolve => {
            setTimeout(resolve, 50)
          })
      )
      expect(load).toHaveBeenCalledTimes(10)
    })

    it('shows a linked message once a page brings it, and not again on the next sync', async () => {
      const load = pages()
      const scroller = scrollerOf(1000, 400)
      const { rerender } = renderHistory('!brought:x', scroller, {
        view: viewOf(['$a'], true),
        focusEventId: '$far'
      })
      await waitFor(() => {
        expect(load).toHaveBeenCalled()
      })
      const far = document.body.appendChild(document.createElement('div'))
      far.id = 'message-$far'
      const shown = jest.fn()
      far.scrollIntoView = shown

      rerender({ view: viewOf(['$far', '$a'], true), focusEventId: '$far' })
      expect(shown).toHaveBeenCalledTimes(1)
      rerender({ view: viewOf(['$far', '$a'], true), focusEventId: '$far' })
      rerender({
        view: viewOf(['$far', '$a', '$b'], true),
        focusEventId: '$far'
      })
      expect(shown).toHaveBeenCalledTimes(1)
      far.remove()
    })

    describe('« Go to a date »', () => {
      const day = (date: string, hours = 10): number =>
        new Date(`${date}T${String(hours).padStart(2, '0')}:00:00`).getTime()
      const dated = (
        messages: readonly { id: string; sentAt: number }[],
        hasOlderMessages = true
      ): ChatView =>
        // The hook reads the ids, the dates and the flag only
        // eslint-disable-next-line no-restricted-syntax
        ({ messages, hasOlderMessages }) as unknown as ChatView
      // The address the hook writes is the one it reads at its next render,
      // as with the router; the pages read when it first wrote it
      let pagesWhenLinked: number[] = []
      const linkedWithin = (load: jest.SpyInstance): void => {
        pagesWhenLinked = []
        // The jump to a date writes an object, a link a function
        mockSetSearchParams.mockImplementation(
          (
            next:
              | ((params: URLSearchParams) => URLSearchParams)
              | Record<string, string>
          ) => {
            if (typeof next === 'function') return undefined
            pagesWhenLinked.push(load.mock.calls.length)
            mockAddress = new URLSearchParams(next).toString()
            return undefined
          }
        )
      }
      afterEach(() => {
        mockAddress = ''
      })

      it('reads the history back to the day, then links its first message', async () => {
        const load = pages()
        linkedWithin(load)
        mockAddress = 'date=2026-01-02'
        const later = { id: '$later', sentAt: day('2026-01-05') }
        const { rerender } = renderHistory('!date:x', scrollerOf(1000, 400), {
          view: dated([later])
        })
        await waitFor(() => {
          expect(load).toHaveBeenCalled()
        })
        expect(mockSetSearchParams).not.toHaveBeenCalled()

        // The page came with the day before and the day itself
        rerender({
          view: dated([
            { id: '$before', sentAt: day('2026-01-01') },
            { id: '$that-day', sentAt: day('2026-01-02') },
            later
          ])
        })

        expect(mockSetSearchParams).toHaveBeenCalledWith(
          { event: '$that-day' },
          { replace: true }
        )
      })

      it('stops after twenty pages, on the oldest message read', async () => {
        const load = pages()
        linkedWithin(load)
        mockAddress = 'date=2020-01-01'
        renderHistory('!old-date:x', scrollerOf(1000, 400), {
          view: dated([{ id: '$recent', sentAt: day('2026-01-05') }])
        })

        await waitFor(() => {
          expect(mockSetSearchParams).toHaveBeenCalledWith(
            { event: '$recent' },
            { replace: true }
          )
        })
        // The last page asked may still come: none after it
        await act(
          () =>
            new Promise(resolve => {
              setTimeout(resolve, 50)
            })
        )
        expect(pagesWhenLinked).toEqual([20])
        expect(load).toHaveBeenCalledTimes(20)
      })
    })

    it('asks for a page on a scroll key at the very top, not on a letter', async () => {
      const load = pages()
      const scroller = scrollerOf(1000, 500)
      renderHistory('!keys:x', scroller, { view: viewOf(['$a'], true) })
      scroller.current.scrollTop = 0

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))
      })
      expect(load).not.toHaveBeenCalled()
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp' }))
      })
      await waitFor(() => {
        expect(load).toHaveBeenCalledTimes(1)
      })
    })

    it('asks for nothing at the top of a room with no older messages', () => {
      const load = pages()
      const scroller = scrollerOf(1000, 500)
      renderHistory('!first:x', scroller, { view: viewOf(['$a'], false) })
      scroller.current.scrollTop = 0

      act(() => {
        scroller.current.dispatchEvent(new Event('wheel'))
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home' }))
      })

      expect(load).not.toHaveBeenCalled()
    })

    it('stops listening once the timeline is gone', () => {
      const load = pages()
      const scroller = scrollerOf(1000, 500)
      const { unmount } = renderHistory('!gone:x', scroller, {
        view: viewOf(['$a'], true)
      })
      scroller.current.scrollTop = 0

      unmount()
      act(() => {
        scroller.current.dispatchEvent(new Event('wheel'))
        scroller.current.dispatchEvent(new Event('touchmove'))
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp' }))
      })

      expect(load).not.toHaveBeenCalled()
    })
  })
})
