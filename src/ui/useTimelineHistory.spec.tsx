/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  fireEvent,
  render as mount,
  renderHook,
  waitFor
} from '@testing-library/react'
import { type ReactElement, type ReactNode, type RefObject } from 'react'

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

// jsdom has no PointerEvent, which useReaderMoves tests every key against
if (typeof PointerEvent === 'undefined') {
  Object.assign(window, { PointerEvent: class extends MouseEvent {} })
}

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

  it('pages nothing back for a space typed in a field beside the timeline', async () => {
    const load = jest
      .spyOn(app.messages, 'loadOlderMessages')
      .mockResolvedValue(undefined as never)
    const scroller = scrollerOf(1000, 500)
    const field = document.body.appendChild(document.createElement('textarea'))
    render(scroller)
    scroller.current.scrollTop = 0
    act(() => {
      fireEvent.keyDown(field, { key: ' ' })
    })
    await pageArrived()
    field.remove()
    expect(load).not.toHaveBeenCalled()
  })

  it('loads an older page for a scroll key with nothing focused', async () => {
    const load = jest
      .spyOn(app.messages, 'loadOlderMessages')
      .mockResolvedValue(undefined as never)
    const scroller = scrollerOf(1000, 500)
    render(scroller)
    scroller.current.scrollTop = 0
    act(() => {
      fireEvent.keyDown(document.body, { key: 'ArrowUp' })
    })
    await waitFor(() => {
      expect(load).toHaveBeenCalledTimes(1)
    })
  })

  // Behind the thread of a call, with no height: a space typed in the thread
  // paged its whole history in (2026-11-09)
  describe('a timeline put away', () => {
    it('pages nothing back by itself', async () => {
      const load = jest
        .spyOn(app.messages, 'loadOlderMessages')
        .mockResolvedValue(undefined as never)
      render(scrollerOf(0, 0))
      await pageArrived()
      expect(load).not.toHaveBeenCalled()
    })

    it('pages nothing back for a scroll key with nothing focused', async () => {
      const load = jest
        .spyOn(app.messages, 'loadOlderMessages')
        .mockResolvedValue(undefined as never)
      render(scrollerOf(0, 0))
      act(() => {
        fireEvent.keyDown(document.body, { key: ' ' })
      })
      await pageArrived()
      expect(load).not.toHaveBeenCalled()
    })

    it('pages nothing below a message far back', async () => {
      const load = newerPages()
      renderFarBack(scrollerOf(0, 0), { anchorEventId: '$far' })
      await pageArrived()
      expect(load).not.toHaveBeenCalled()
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

// « When you scroll until "Load older messages" and keep scrolling, you jump
// straight to the next "Load older messages" » (Clément, 2026-11-10): a page
// of older messages comes above what the reader sees, never moves it
describe.each([
  ['with scroll anchoring (Chrome, Firefox)', true],
  ['without scroll anchoring', false]
])('a page of older messages, in a browser %s', (_browser, anchoring) => {
  // jsdom lays nothing out: every message is a row of ROW px, the list
  // shows LIST px of them, LIST_TOP px down the page, under the app bar and
  // the header of the room
  const ROW = 60
  const LIST = 500
  const LIST_TOP = 120
  let layout: jest.SpyInstance | undefined
  let rooms = 0

  // jsdom has no pointer events; the reader's moves are told from them
  const hadPointerEvent = 'PointerEvent' in globalThis
  beforeAll(() => {
    if (!hadPointerEvent) {
      Object.assign(globalThis, { PointerEvent: class extends MouseEvent {} })
    }
  })
  afterAll(() => {
    if (!hadPointerEvent) Reflect.deleteProperty(globalThis, 'PointerEvent')
  })
  afterEach(() => {
    layout?.mockRestore()
  })

  /**
   * A list laid out as a browser does: its rows from the messages in the
   * page, its scroll kept within them and, with scroll anchoring, the row
   * at the top kept in place when rows come above it.
   */
  function laidOutList(): {
    scroller: RefObject<HTMLDivElement | null>
    list: () => HTMLDivElement
    firstInView: () => { id: string; distance: number }
    distanceOf: (id: string) => number
  } {
    let element: HTMLDivElement | null = null
    let top = 0
    let anchor: { id: string; distance: number } | null = null
    const list = (): HTMLDivElement => {
      if (!element) throw new Error('the list is not in the page')
      return element
    }
    const rows = (): HTMLElement[] => [
      ...list().querySelectorAll<HTMLElement>('[data-message]')
    ]
    const clamp = (value: number): number =>
      Math.max(0, Math.min(value, rows().length * ROW - LIST))
    const noteAnchor = (): void => {
      const index = Math.floor(top / ROW)
      const row = rows()[index]
      anchor = row ? { id: row.id, distance: index * ROW - top } : null
    }
    // Run before every read of the layout, as a browser lays out then
    const lay = (): void => {
      const index = anchor ? rows().findIndex(row => row.id === anchor?.id) : -1
      if (anchoring && anchor && index >= 0) {
        top = clamp(index * ROW - anchor.distance)
      } else {
        top = clamp(top)
      }
      noteAnchor()
    }
    layout = jest
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: Element) {
        if (!element) return { top: 0 } as DOMRect
        if (this === element) return { top: LIST_TOP } as DOMRect
        lay()
        const index = rows().indexOf(this as HTMLElement)
        const at = LIST_TOP + index * ROW - top
        return { top: at, bottom: at + ROW } as DOMRect
      })
    const scroller = {
      get current(): HTMLDivElement | null {
        return element
      },
      set current(attached: HTMLDivElement | null) {
        element = attached
        if (!attached) return
        Object.defineProperty(attached, 'clientHeight', { value: LIST })
        Object.defineProperty(attached, 'scrollHeight', {
          get: () => {
            lay()
            return rows().length * ROW
          }
        })
        Object.defineProperty(attached, 'scrollTop', {
          get: () => {
            lay()
            return top
          },
          set: (value: number) => {
            lay()
            top = clamp(value)
            noteAnchor()
          }
        })
      }
    }
    const distanceOf = (id: string): number => {
      const row = document.getElementById(id)
      if (!row) throw new Error(`${id} is not in the page`)
      return (
        row.getBoundingClientRect().top - list().getBoundingClientRect().top
      )
    }
    return {
      scroller,
      list,
      distanceOf,
      firstInView: () => {
        const scrollTop = list().scrollTop
        const row = rows().find((_row, index) => index * ROW + ROW > scrollTop)
        if (!row) throw new Error('no message in view')
        return { id: row.id, distance: distanceOf(row.id) }
      }
    }
  }

  /** The messages `from` to `to` (excluded), oldest first. */
  const messagesFrom = (from: number, to: number): { id: string }[] =>
    Array.from({ length: to - from }, (_, index) => ({
      id: `m${String(from + index)}`,
      sentAt: from + index,
      isOwn: false
    }))

  const viewOf = (
    messages: { id: string }[],
    hasOlderMessages: boolean
  ): ChatView =>
    // The hook reads the messages and the flag only
    // eslint-disable-next-line no-restricted-syntax
    ({ messages, hasOlderMessages }) as unknown as ChatView

  /** The list of a conversation as ChatPane and Timeline mount it. */
  function Conversation({
    roomId,
    view: held,
    scroller
  }: {
    roomId: string
    view: ChatView
    scroller: RefObject<HTMLDivElement | null>
  }): ReactElement {
    const history = useTimelineHistory({
      roomId,
      view: held,
      focusEventId: null,
      scroller
    })
    return (
      <div
        ref={scroller}
        onScroll={event => {
          const element = event.currentTarget
          // As Timeline tells it
          history.atBottom.current =
            element.scrollHeight - element.scrollTop - element.clientHeight < 1
          history.onScroll(history.atBottom.current)
        }}
      >
        {history.shown.messages.map(message => (
          <div key={message.id} id={`message-${message.id}`} data-message />
        ))}
      </div>
    )
  }

  /** Opens a conversation holding `held`, its reader at the bottom. */
  function open(held: ChatView): {
    list: ReturnType<typeof laidOutList>
    showView: (next: ChatView) => void
  } {
    rooms += 1
    // A room of its own: where the previous one was left stays in memory
    const roomId = `!older${String(rooms)}:x`
    const list = laidOutList()
    const { rerender } = mount(
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:x' }}>
          <Conversation roomId={roomId} view={held} scroller={list.scroller} />
        </ChatAppProvider>
      </QueryClientProvider>
    )
    return {
      list,
      showView: next => {
        rerender(
          <QueryClientProvider client={new QueryClient()}>
            <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:x' }}>
              <Conversation
                roomId={roomId}
                view={next}
                scroller={list.scroller}
              />
            </ChatAppProvider>
          </QueryClientProvider>
        )
      }
    }
  }

  /** The reader turns the wheel and the list scrolls to `scrollTop`. */
  function readTo(list: HTMLDivElement, scrollTop: number): void {
    fireEvent.wheel(list)
    list.scrollTop = scrollTop
    fireEvent.scroll(list)
  }

  /** The page from the server comes when the test says so. */
  function holdServerPage(): {
    load: jest.SpyInstance
    answer: () => void
  } {
    const page = Promise.withResolvers<never>()
    const load = jest
      .spyOn(app.messages, 'loadOlderMessages')
      .mockReturnValue(page.promise)
    return {
      load,
      answer: () => {
        page.resolve(undefined as never)
      }
    }
  }

  const frames = (count: number): Promise<void> =>
    act(async () => {
      for (let frame = 0; frame < count; frame += 1) {
        await new Promise(resolve => requestAnimationFrame(resolve))
      }
    })

  // 50 messages of 60 px: the reader 320 px down is in the top 20 % of the
  // history, which asks for the next page, the first message in view 20 px
  // over the top of the list
  const READING_AT = 320

  it('keeps the message the reader is on in place when a page from the server comes above it', async () => {
    const { load, answer } = holdServerPage()
    const { list, showView } = open(viewOf(messagesFrom(50, 100), true))
    readTo(list.list(), READING_AT)
    const seen = list.firstInView()
    await waitFor(() => {
      expect(load).toHaveBeenCalled()
    })

    act(() => {
      answer()
      showView(viewOf(messagesFrom(0, 100), true))
    })
    await frames(2)

    expect(document.getElementById('message-m0')).not.toBeNull()
    expect(list.distanceOf(seen.id)).toBe(seen.distance)
  })

  it('keeps the message the reader is on in place when a page held in memory shows above it', async () => {
    const { load } = holdServerPage()
    // 120 held, the latest 50 shown: the next page needs no request
    const { list } = open(viewOf(messagesFrom(0, 120), false))
    expect(document.getElementById('message-m69')).toBeNull()
    readTo(list.list(), READING_AT)
    const seen = list.firstInView()

    await frames(2)

    expect(document.getElementById('message-m69')).not.toBeNull()
    expect(load).not.toHaveBeenCalled()
    expect(list.distanceOf(seen.id)).toBe(seen.distance)
  })

  it('leaves the reader where they are while a page the server answered has not shown yet', async () => {
    const { load, answer } = holdServerPage()
    const { list } = open(viewOf(messagesFrom(50, 100), true))
    readTo(list.list(), READING_AT)
    const seen = list.firstInView()
    await waitFor(() => {
      expect(load).toHaveBeenCalled()
    })

    // The request answered; the views of the room are read again
    act(() => {
      answer()
    })
    await frames(2)

    expect(document.getElementById('message-m49')).toBeNull()
    expect(list.distanceOf(seen.id)).toBe(seen.distance)
  })

  it('keeps the message the reader is on in place when the page shows a few frames after the server answered', async () => {
    const { load, answer } = holdServerPage()
    const { list, showView } = open(viewOf(messagesFrom(50, 100), true))
    readTo(list.list(), READING_AT)
    const seen = list.firstInView()
    await waitFor(() => {
      expect(load).toHaveBeenCalled()
    })

    act(() => {
      answer()
    })
    await frames(2)
    showView(viewOf(messagesFrom(0, 100), true))
    await frames(2)

    expect(document.getElementById('message-m0')).not.toBeNull()
    expect(list.distanceOf(seen.id)).toBe(seen.distance)
  })

  it('keeps the message a reader still scrolling has reached in place when the page comes above it', async () => {
    const { load, answer } = holdServerPage()
    const { list, showView } = open(viewOf(messagesFrom(50, 100), true))
    readTo(list.list(), READING_AT)
    await waitFor(() => {
      expect(load).toHaveBeenCalled()
    })
    // The reader keeps scrolling up while the page is on its way
    readTo(list.list(), 200)
    const seen = list.firstInView()

    act(() => {
      answer()
      showView(viewOf(messagesFrom(0, 100), true))
    })
    await frames(2)

    expect(document.getElementById('message-m0')).not.toBeNull()
    expect(list.distanceOf(seen.id)).toBe(seen.distance)
  })
})
