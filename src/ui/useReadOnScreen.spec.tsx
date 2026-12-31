/** @jest-environment jsdom */
import { act, renderHook, type RenderHookResult } from '@testing-library/react'
import { type RefObject } from 'react'

import { markTeamsTab } from '@/adapters/browser/teamsTabStorage'
import { type Message } from '@/domain/message'
import { aMessage } from '@/test/builders'

import { useReadLanding, useReadOnScreen } from './useReadOnScreen'

const ROOM = '!room:localhost'
const IN_FRAME = '/embed/rooms/room'
const ALONE = '/rooms/room'
const SETTLED_MS = 200
const VIEW_BOTTOM = 500

const message = (id: string, isOwn = false): Message => aMessage({ id, isOwn })

interface Shown {
  unread: number
  messages: readonly Message[] | undefined
}

const opened = (ids: string[], unread: number): Shown => ({
  unread,
  messages: ids.map(id => message(id))
})

let isHidden = false
let isFocused = true
const bottoms = new Map<string, number>()
let now = Date.now()
let covering: Element | null = null

const settle = (ms = SETTLED_MS): void => {
  act(() => {
    jest.advanceTimersByTime(ms)
  })
}

const setPage = (page: { hidden?: boolean; focused?: boolean }): void => {
  act(() => {
    if (page.hidden !== undefined) {
      isHidden = page.hidden
      document.dispatchEvent(new Event('visibilitychange'))
    }
    if (page.focused !== undefined) {
      isFocused = page.focused
      window.dispatchEvent(new Event(page.focused ? 'focus' : 'blur'))
    }
  })
  settle()
}

const use = (event: Event): void => {
  act(() => {
    window.dispatchEvent(event)
  })
  settle()
}

const moveTo = (screenX: number, screenY = 5): Event =>
  Object.assign(new Event('pointermove'), { screenX, screenY })

const leaveWith = (pointerType: string): void => {
  act(() => {
    document.documentElement.dispatchEvent(
      Object.assign(new Event('pointerleave'), { pointerType })
    )
  })
  settle()
}

function aScroller(height = VIEW_BOTTOM): RefObject<HTMLDivElement> {
  const element = document.createElement('div')
  element.dataset.scroller = 'yes'
  Object.defineProperty(element, 'clientHeight', { value: height })
  document.body.append(element)
  return { current: element }
}

function lay(scroller: RefObject<HTMLDivElement>, shown: Shown): void {
  for (const { id } of shown.messages ?? []) {
    const anchor = `message-${id}`
    if (document.getElementById(anchor)) continue
    const element = document.createElement('div')
    element.id = anchor
    scroller.current.append(element)
  }
}

type Setup = RenderHookResult<string | null, Shown> & {
  read: jest.Mock
  scroller: RefObject<HTMLDivElement>
}

function setup(first: Shown, threadId?: string): Setup {
  const read = jest.fn().mockResolvedValue({ ok: true })
  const scroller = aScroller()
  lay(scroller, first)
  const hook = renderHook(
    (shown: Shown) =>
      useReadOnScreen({ roomId: ROOM, read, scroller, threadId, ...shown }),
    { initialProps: first }
  )
  settle()
  return {
    ...hook,
    read,
    scroller,
    rerender: (shown: Shown = first) => {
      lay(scroller, shown)
      hook.rerender(shown)
      settle()
    }
  }
}

const lastShown = (read: jest.Mock): unknown =>
  (read.mock.calls as [string, { shownId: unknown }][]).at(-1)?.[1].shownId

beforeEach(() => {
  isHidden = false
  isFocused = true
  bottoms.clear()
  document.body.innerHTML = ''
  window.history.pushState(null, '', ALONE)
  now += 3_600_000
  jest.useFakeTimers({ now })
  jest
    .spyOn(document, 'visibilityState', 'get')
    .mockImplementation(() => (isHidden ? 'hidden' : 'visible'))
  jest.spyOn(document, 'hasFocus').mockImplementation(() => isFocused)
  covering = null
  document.elementFromPoint = () => covering
  jest
    .spyOn(Element.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: Element) {
      const bottom = this.id
        ? (bottoms.get(this.id.replace('message-', '')) ?? 100)
        : VIEW_BOTTOM
      return { bottom, top: 0 } as DOMRect
    })
})

afterEach(() => {
  jest.useRealTimers()
  jest.restoreAllMocks()
})

describe('what is on screen', () => {
  it('reads up to the last message on screen, what is below it unread', () => {
    bottoms.set('c', 600)
    bottoms.set('d', 700)
    const { read } = setup(opened(['a', 'b', 'c', 'd'], 3))
    expect(read).toHaveBeenCalledTimes(1)
    expect(read).toHaveBeenCalledWith(ROOM, {
      threadId: 'main',
      shownId: 'b',
      orderedIds: ['a', 'b', 'c', 'd'],
      isAtEnd: false,
      isOpening: true
    })
  })

  it('leaves a deleted message out: the count of the room does not hold it', () => {
    bottoms.set('gone', 600)
    const { read } = setup({
      ...opened(['a'], 1),
      messages: [message('a'), aMessage({ id: 'gone', notice: 'deleted' })]
    })
    expect(read).toHaveBeenCalledWith(ROOM, {
      threadId: 'main',
      shownId: 'a',
      orderedIds: ['a'],
      isAtEnd: false,
      isOpening: true
    })
  })

  it('reads further as the user scrolls down', () => {
    bottoms.set('b', 600)
    const { read, scroller } = setup(opened(['a', 'b'], 2))
    expect(lastShown(read)).toBe('a')
    bottoms.set('b', 450)
    act(() => {
      scroller.current.dispatchEvent(new Event('scroll'))
    })
    settle()
    expect(read).toHaveBeenCalledTimes(2)
    expect(lastShown(read)).toBe('b')
  })

  it('waits for the scroll to settle', () => {
    bottoms.set('a', 900)
    const { read, scroller } = setup(opened(['a'], 1))
    read.mockClear()
    bottoms.set('a', 400)
    for (let frame = 0; frame < 5; frame += 1) {
      act(() => {
        scroller.current.dispatchEvent(new Event('scroll'))
        jest.advanceTimersByTime(SETTLED_MS - 1)
      })
    }
    expect(read).not.toHaveBeenCalled()
    settle()
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('leaves out what the user wrote', () => {
    const read = jest.fn().mockResolvedValue({ ok: true })
    const scroller = aScroller()
    const shown = {
      unread: 1,
      messages: [message('a'), message('mine', true)]
    }
    lay(scroller, shown)
    renderHook(() =>
      useReadOnScreen({ roomId: ROOM, read, scroller, ...shown })
    )
    settle()
    expect(read).toHaveBeenCalledWith(ROOM, {
      threadId: 'main',
      shownId: 'a',
      orderedIds: ['a'],
      isAtEnd: true,
      isOpening: true
    })
  })

  it('counts a message that ends within a pixel of the bottom', () => {
    bottoms.set('a', VIEW_BOTTOM + 1)
    bottoms.set('b', VIEW_BOTTOM + 2)
    const { read } = setup(opened(['a', 'b'], 2))
    expect(lastShown(read)).toBe('a')
  })

  it('says nothing is shown when every message is below', () => {
    bottoms.set('a', 900)
    const { read } = setup(opened(['a'], 1))
    expect(lastShown(read)).toBeNull()
  })

  it('reads nothing of a timeline with no height: hidden behind a call', () => {
    const read = jest.fn().mockResolvedValue({ ok: true })
    const scroller = aScroller(0)
    const shown = opened(['a'], 1)
    lay(scroller, shown)
    renderHook(() =>
      useReadOnScreen({ roomId: ROOM, read, scroller, ...shown })
    )
    settle()
    expect(read).not.toHaveBeenCalled()
  })

  it('tells the thread it shows', () => {
    const { read } = setup(opened(['r1'], 1), '$root')
    expect(read).toHaveBeenCalledWith(ROOM, {
      threadId: '$root',
      shownId: 'r1',
      orderedIds: ['r1'],
      isAtEnd: true,
      isOpening: true
    })
  })

  it('waits for the messages to be in', () => {
    const { read } = setup({ unread: 2, messages: undefined })
    expect(read).not.toHaveBeenCalled()
  })

  it('reads a new message once', () => {
    const { read, rerender } = setup(opened(['a'], 0))
    read.mockClear()
    rerender(opened(['a', 'b'], 1))
    rerender(opened(['a', 'b'], 1))
    expect(read).toHaveBeenCalledTimes(1)
    expect(lastShown(read)).toBe('b')
  })

  it('stops following the scroll at unmount', () => {
    bottoms.set('a', 900)
    const { read, unmount, scroller } = setup(opened(['a'], 1))
    read.mockClear()
    const element = scroller.current
    unmount()
    bottoms.set('a', 400)
    act(() => {
      element.dispatchEvent(new Event('scroll'))
    })
    settle()
    expect(read).not.toHaveBeenCalled()
  })

  it('asks again when the count comes after the messages', () => {
    const { read, rerender } = setup(opened(['a'], 1))
    read.mockClear()
    rerender(opened(['a'], 2))
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('asks even with nothing counted: a thread not followed counts nothing', () => {
    const { read, rerender } = setup(opened(['r1'], 0), '$root')
    read.mockClear()
    rerender(opened(['r1', 'r2'], 0))
    expect(lastShown(read)).toBe('r2')
  })

  it('says the opening once, after it went through', async () => {
    const { read, rerender } = setup(opened(['a'], 1))
    await act(async () => {
      await Promise.resolve()
    })
    rerender(opened(['a', 'b'], 2))
    const calls = read.mock.calls as [string, { isOpening: boolean }][]
    expect(calls.map(([, shown]) => shown.isOpening)).toEqual([true, false])
  })

  it('says the opening again after it was refused', async () => {
    const read = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, error: 'room_not_found' })
      .mockResolvedValue({ ok: true })
    const scroller = aScroller()
    const first = opened(['a'], 1)
    lay(scroller, first)
    const { rerender } = renderHook(
      (shown: Shown) =>
        useReadOnScreen({ roomId: ROOM, read, scroller, ...shown }),
      { initialProps: first }
    )
    settle()
    await act(async () => {
      await Promise.resolve()
    })
    rerender(opened(['a'], 2))
    settle()
    const calls = read.mock.calls as [string, { isOpening: boolean }][]
    expect(calls.map(([, shown]) => shown.isOpening)).toEqual([true, true])
  })

  it('opens a timeline with nothing of others: the mark « unread » goes', () => {
    const read = jest.fn().mockResolvedValue({ ok: true })
    const scroller = aScroller()
    const shown = { unread: 1, messages: [message('mine', true)] }
    lay(scroller, shown)
    renderHook(() =>
      useReadOnScreen({ roomId: ROOM, read, scroller, ...shown })
    )
    settle()
    expect(read).toHaveBeenCalledWith(ROOM, {
      threadId: 'main',
      shownId: null,
      orderedIds: [],
      isAtEnd: true,
      isOpening: true
    })
  })

  it('asks nothing more with nothing shown, off the end', async () => {
    bottoms.set('a', 900)
    const { read, rerender } = setup(opened(['a'], 1))
    await act(async () => {
      await Promise.resolve()
    })
    read.mockClear()
    rerender(opened(['a'], 2))
    expect(read).not.toHaveBeenCalled()
  })

  it('says the end is not reached while the last message is below', () => {
    bottoms.set('mine', 900)
    const read = jest.fn().mockResolvedValue({ ok: true })
    const scroller = aScroller()
    const shown = {
      unread: 1,
      messages: [message('a'), message('mine', true)]
    }
    lay(scroller, shown)
    renderHook(() =>
      useReadOnScreen({ roomId: ROOM, read, scroller, ...shown })
    )
    settle()
    expect(read).toHaveBeenCalledWith(
      ROOM,
      expect.objectContaining({ shownId: 'a', isAtEnd: false })
    )
  })

  it('reads nothing under what covers the timeline, then reads on the next use', () => {
    const { read, rerender } = setup(opened(['a'], 0))
    read.mockClear()
    covering = document.body.appendChild(document.createElement('div'))
    rerender(opened(['a', 'b'], 1))
    expect(read).not.toHaveBeenCalled()
    covering = null
    use(new Event('pointerdown'))
    expect(lastShown(read)).toBe('b')
  })

  it('reads beside what covers its right half: a thread window', () => {
    const { read, scroller, rerender } = setup(opened(['a'], 0))
    read.mockClear()
    jest.spyOn(scroller.current, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 800,
      height: 400,
      bottom: VIEW_BOTTOM
    } as DOMRect)
    const windowOver = document.body.appendChild(document.createElement('div'))
    document.elementFromPoint = x => (x >= 400 ? windowOver : scroller.current)
    rerender(opened(['a', 'b'], 1))
    expect(lastShown(read)).toBe('b')
  })

  it('does not read the messages a call window hides, its top half free', () => {
    const { read, scroller, rerender } = setup(opened(['a'], 1))
    scroller.current.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 800,
        height: 400,
        bottom: VIEW_BOTTOM
      }) as DOMRect
    const windowOver = document.body.appendChild(document.createElement('div'))
    document.elementFromPoint = (_, y) =>
      y >= 250 ? windowOver : scroller.current
    bottoms.set('a', 100)
    bottoms.set('b', 300)
    rerender(opened(['a', 'b'], 2))
    settle()

    expect(lastShown(read)).toBe('a')
    expect((read.mock.lastCall as unknown[])[1]).toMatchObject({
      isAtEnd: false
    })
  })

  it('counts a message of another timeline as not shown', () => {
    const { read, rerender } = setup(opened(['a'], 1))
    const elsewhere = document.body.appendChild(document.createElement('div'))
    elsewhere.id = 'message-b'
    rerender(opened(['a', 'b'], 2))

    expect(lastShown(read)).toBe('a')
    expect((read.mock.lastCall as unknown[])[1]).toMatchObject({
      isAtEnd: false
    })
  })

  it('looks at the middle and at the left quarter, to see what covers it', () => {
    const points: number[][] = []
    document.elementFromPoint = (x, y) => {
      points.push([x, y])
      return document.body
    }
    const { scroller } = setup(opened(['a'], 1))
    jest.spyOn(scroller.current, 'getBoundingClientRect').mockReturnValue({
      left: 10,
      top: 100,
      width: 200,
      height: 400,
      bottom: VIEW_BOTTOM
    } as DOMRect)
    points.length = 0
    use(new Event('pointerdown'))
    expect(points).toEqual([
      [110, 300],
      [60, 300]
    ])
  })

  it('reads a timeline shown again on the use that showed it', () => {
    const read = jest.fn().mockResolvedValue({ ok: true })
    const element = document.createElement('div')
    element.dataset.scroller = 'yes'
    let height = 0
    Object.defineProperty(element, 'clientHeight', { get: () => height })
    document.body.append(element)
    const shown = opened(['a'], 1)
    lay({ current: element }, shown)
    renderHook(() =>
      useReadOnScreen({
        roomId: ROOM,
        read,
        scroller: { current: element },
        ...shown
      })
    )
    settle()
    expect(read).not.toHaveBeenCalled()
    height = 300
    use(new Event('pointerdown'))
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('tells every timeline open of a move: a room and its thread', () => {
    const room = setup(opened(['a'], 0))
    const thread = setup(opened(['r1'], 0), '$root')
    room.read.mockClear()
    thread.read.mockClear()
    settle(40_000)
    room.rerender(opened(['a', 'b'], 1))
    thread.rerender(opened(['r1', 'r2'], 1))
    use(moveTo(70))
    expect(lastShown(room.read)).toBe('b')
    expect(lastShown(thread.read)).toBe('r2')
  })

  it('reads on the use after a message that came as the delay ended', () => {
    const { read, rerender } = setup(opened(['a'], 0))
    read.mockClear()
    settle(29_900)
    rerender(opened(['a', 'b'], 1))
    expect(read).not.toHaveBeenCalled()
    use(new Event('pointerdown'))
    expect(lastShown(read)).toBe('b')
  })

  it('stops at unmount', () => {
    const { read, unmount, rerender } = setup(opened(['a'], 0))
    read.mockClear()
    rerender(opened(['a', 'b'], 1))
    read.mockClear()
    unmount()
    settle()
    expect(read).not.toHaveBeenCalled()
  })
})

describe('the user is on something else', () => {
  it('reads nothing while another window has the focus', () => {
    const { read, rerender } = setup(opened(['a'], 0))
    read.mockClear()
    setPage({ focused: false })
    rerender(opened(['a', 'b'], 1))
    expect(read).not.toHaveBeenCalled()
  })

  it('reads nothing while the tab is hidden', () => {
    const { read, rerender } = setup(opened(['a'], 0))
    read.mockClear()
    setPage({ hidden: true })
    rerender(opened(['a', 'b'], 1))
    expect(read).not.toHaveBeenCalled()
  })

  it('reads nothing of a room opened in a tab in the background', () => {
    isHidden = true
    isFocused = false
    const { read } = setup(opened(['a'], 1))
    expect(read).not.toHaveBeenCalled()
  })

  it('reads them once the user is back', () => {
    const { read, rerender } = setup(opened(['a'], 0))
    read.mockClear()
    setPage({ focused: false })
    rerender(opened(['a', 'b'], 1))
    setPage({ focused: true })
    expect(read).toHaveBeenCalledTimes(1)
    expect(lastShown(read)).toBe('b')
  })

  it('reads them on the tab showing again with the focus', () => {
    const { read, rerender } = setup(opened(['a'], 0))
    read.mockClear()
    setPage({ hidden: true })
    rerender(opened(['a', 'b'], 1))
    settle(31_000)
    setPage({ hidden: false })
    expect(lastShown(read)).toBe('b')
  })

  it('still reads nothing when the tab shows again without the focus', () => {
    const { read, rerender } = setup(opened(['a'], 0))
    read.mockClear()
    setPage({ hidden: true, focused: false })
    rerender(opened(['a', 'b'], 1))
    setPage({ hidden: false })
    expect(read).not.toHaveBeenCalled()
  })

  it('reads nothing more on coming back with nothing new', () => {
    const { read } = setup(opened(['a', 'b'], 1))
    setPage({ focused: false })
    setPage({ focused: true })
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('never counts a move: the pointer may rest on a window left behind', () => {
    isFocused = false
    const { read } = setup(opened(['a'], 1))
    use(new Event('pointermove'))
    expect(read).not.toHaveBeenCalled()
  })
})

describe('the user walked away from a page left with the focus', () => {
  it('reads what comes for 30 s after the last use', () => {
    const { read, rerender } = setup(opened(['a'], 0))
    read.mockClear()
    settle(29_000)
    rerender(opened(['a', 'b'], 1))
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('reads nothing after that', () => {
    const { read, rerender } = setup(opened(['a'], 0))
    read.mockClear()
    settle(30_000)
    rerender(opened(['a', 'b'], 1))
    expect(read).not.toHaveBeenCalled()
  })

  it.each(['pointermove', 'pointerdown', 'wheel', 'keydown', 'touchstart'])(
    'reads on a %s of the user back',
    type => {
      const { read, rerender } = setup(opened(['a'], 0))
      read.mockClear()
      settle(30_000)
      rerender(opened(['a', 'b'], 1))
      use(new Event(type))
      expect(read).toHaveBeenCalledTimes(1)
    }
  )
})

describe('a read that failed', () => {
  const flush = async (): Promise<void> => {
    await act(async () => {
      await Promise.resolve()
    })
  }

  it('goes out again on the return after a refusal', async () => {
    const { read, rerender } = setup(opened(['a'], 0))
    read.mockClear()
    read.mockResolvedValueOnce({ ok: false, error: 'request_failed' })
    rerender(opened(['a', 'b'], 1))
    await flush()
    settle(30_000)
    setPage({ focused: false })
    setPage({ focused: true })
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('waits 30 s before asking the same again: no request per move', async () => {
    const { read, rerender } = setup(opened(['a'], 0))
    read.mockClear()
    read.mockResolvedValue({ ok: false, error: 'request_failed' })
    rerender(opened(['a', 'b'], 1))
    await flush()
    use(moveTo(31))
    use(moveTo(32))
    expect(read).toHaveBeenCalledTimes(1)
    settle(30_000)
    use(moveTo(33))
    expect(read).toHaveBeenCalledTimes(2)
    await flush()
    use(moveTo(34))
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('leaves a newer read alone when an older one is refused', async () => {
    let refuse: (result: { ok: boolean }) => void = () => undefined
    const { read, rerender } = setup(opened(['a'], 0))
    read.mockClear()
    read.mockReturnValueOnce(
      new Promise(resolve => {
        refuse = resolve
      })
    )
    rerender(opened(['a', 'b'], 1))
    rerender(opened(['a', 'b', 'c'], 2))
    refuse({ ok: false })
    await flush()
    settle(30_000)
    use(moveTo(41))
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('asks at once for what is new, after a refusal', async () => {
    const { read, rerender } = setup(opened(['a'], 0))
    read.mockClear()
    read.mockResolvedValueOnce({ ok: false, error: 'request_failed' })
    rerender(opened(['a', 'b'], 1))
    await flush()
    rerender(opened(['a', 'b', 'c'], 2))
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('goes out again after a request that threw', async () => {
    const { read, rerender } = setup(opened(['a'], 0))
    read.mockClear()
    read.mockRejectedValueOnce(new Error('worker gone'))
    rerender(opened(['a', 'b'], 1))
    await flush()
    await flush()
    settle(30_000)
    setPage({ focused: false })
    setPage({ focused: true })
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('does not undo a newer read that went through', async () => {
    let refuse: (result: { ok: boolean }) => void = () => undefined
    const { read, rerender } = setup(opened(['a'], 0))
    read.mockClear()
    read.mockReturnValueOnce(
      new Promise(resolve => {
        refuse = resolve
      })
    )
    rerender(opened(['a', 'b'], 1))
    rerender(opened(['a', 'b', 'c'], 2))
    refuse({ ok: false })
    await flush()
    rerender(opened(['a', 'b', 'c'], 2))
    expect(read).toHaveBeenCalledTimes(2)
  })
})

describe('the « New messages » separator', () => {
  it('goes over what was unread as the room opened', () => {
    const { result, rerender } = setup(opened(['a', 'b'], 1))
    expect(result.current).toBe('b')
    rerender(opened(['a', 'b'], 0))
    expect(result.current).toBe('b')
  })

  it('shows what came while the user was away', () => {
    const { result, rerender } = setup(opened(['a', 'b'], 1))
    rerender(opened(['a', 'b'], 0))
    setPage({ focused: false })
    rerender(opened(['a', 'b', 'c', 'd'], 2))
    expect(result.current).toBe('c')
    setPage({ focused: true })
    expect(result.current).toBe('c')
  })

  it('stays when the user comes back with nothing new', () => {
    const { result, rerender } = setup(opened(['a', 'b'], 1))
    rerender(opened(['a', 'b'], 0))
    setPage({ focused: false })
    setPage({ focused: true })
    expect(result.current).toBe('b')
  })

  it('stays on leaving a room marked unread by hand, nothing new in it', () => {
    const { result, rerender } = setup(opened(['a', 'b'], 2))
    expect(result.current).toBe('a')
    rerender(opened(['a', 'b'], 0))
    rerender(opened(['a', 'b', 'c'], 1))
    rerender(opened(['a', 'b', 'c'], 0))
    rerender(opened(['a', 'b', 'c'], 1))
    setPage({ focused: false })
    expect(result.current).toBe('a')
  })

  it('draws nothing more for what changes while the user is away', () => {
    let renders = 0
    const read = jest.fn().mockResolvedValue({ ok: true })
    const scroller = aScroller()
    const { rerender } = renderHook(
      (shown: Shown) => {
        renders += 1
        return useReadOnScreen({ roomId: ROOM, read, scroller, ...shown })
      },
      { initialProps: opened(['a'], 0) }
    )
    setPage({ focused: false })
    rerender(opened(['a', 'b'], 1))
    const before = renders
    rerender(opened(['a', 'b'], 1))
    expect(renders - before).toBe(1)
  })

  it('belongs to one room', () => {
    const read = jest.fn().mockResolvedValue({ ok: true })
    const scroller = aScroller()
    const { result, rerender } = renderHook(
      ({ roomId, ...shown }: Shown & { roomId: string }) =>
        useReadOnScreen({ roomId, read, scroller, ...shown }),
      { initialProps: { roomId: ROOM, ...opened(['a', 'b'], 1) } }
    )
    expect(result.current).toBe('b')
    rerender({ roomId: '!other:localhost', ...opened(['x'], 0) })
    expect(result.current).toBeNull()
  })
})

describe('in the frame of Twake Space', () => {
  beforeEach(() => {
    window.history.pushState(null, '', IN_FRAME)
    isFocused = false
  })

  it('reads nothing before the user uses the frame', () => {
    const { read } = setup(opened(['a'], 1))
    expect(read).not.toHaveBeenCalled()
  })

  it.each(['pointermove', 'pointerdown', 'wheel', 'keydown', 'touchstart'])(
    'reads on a %s, the focus staying in the page of Space',
    type => {
      const { read } = setup(opened(['a'], 1))
      use(new Event(type))
      expect(read).toHaveBeenCalledTimes(1)
    }
  )

  it('counts a use on a control that keeps its events to itself', () => {
    const { read } = setup(opened(['a'], 1))
    const control = document.body.appendChild(document.createElement('button'))
    control.addEventListener('pointerdown', event => {
      event.stopPropagation()
    })
    act(() => {
      control.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    })
    settle()
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('remembers a use across a change of room', () => {
    const first = setup(opened(['a'], 0))
    use(new Event('pointermove'))
    first.unmount()
    const { read } = setup(opened(['x'], 1))
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('ignores a move the pointer did not make: a page moving under it', () => {
    const { read, rerender } = setup(opened(['a'], 0))
    use(moveTo(10))
    settle(30_000)
    use(moveTo(10))
    read.mockClear()
    rerender(opened(['a', 'b'], 1))
    expect(read).not.toHaveBeenCalled()
    use(moveTo(11))
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('keeps that place across a change of room', () => {
    const first = setup(opened(['a'], 0))
    use(moveTo(20, 7))
    first.unmount()
    settle(30_000)
    const { read } = setup(opened(['x'], 1))
    use(moveTo(20, 7))
    expect(read).not.toHaveBeenCalled()
  })

  it('reads what comes while the user is using it', () => {
    const { read, rerender } = setup(opened(['a'], 0))
    use(new Event('pointermove'))
    settle(29_000)
    read.mockClear()
    rerender(opened(['a', 'b'], 1))
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('stops reading 30 s after the last use', () => {
    const { read, rerender } = setup(opened(['a'], 0))
    use(new Event('pointermove'))
    settle(30_000)
    read.mockClear()
    rerender(opened(['a', 'b'], 1))
    expect(read).not.toHaveBeenCalled()
  })

  it('reads again on the next use', () => {
    const { read, rerender } = setup(opened(['a'], 0))
    use(new Event('pointermove'))
    settle(31_000)
    read.mockClear()
    rerender(opened(['a', 'b'], 1))
    use(new Event('wheel'))
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('stops reading as the pointer leaves the frame for the page of Space', () => {
    const { read, rerender } = setup(opened(['a'], 0))
    use(moveTo(1))
    leaveWith('mouse')
    read.mockClear()
    rerender(opened(['a', 'b'], 1))
    expect(read).not.toHaveBeenCalled()
    use(moveTo(2))
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('stops reading as the frame loses the focus, the pointer at rest on it', () => {
    isFocused = true
    const { read, rerender } = setup(opened(['a'], 0))
    use(new Event('pointerdown'))
    setPage({ focused: false })
    read.mockClear()
    rerender(opened(['a', 'b'], 1))
    expect(read).not.toHaveBeenCalled()
  })

  it.each(['touch', 'pen'])(
    'keeps reading after a %s lifts: it always leaves',
    pointerType => {
      const { read, rerender } = setup(opened(['a'], 0))
      use(new Event('pointerdown'))
      leaveWith(pointerType)
      read.mockClear()
      rerender(opened(['a', 'b'], 1))
      expect(read).toHaveBeenCalledTimes(1)
    }
  )

  it('stops listening with the room gone', () => {
    const { unmount } = setup(opened(['a'], 0))
    unmount()
    use(new Event('pointermove'))
    const { read } = setup(opened(['a'], 1))
    expect(read).not.toHaveBeenCalled()
  })

  it('reads nothing of a hidden frame, even used a moment ago', () => {
    const { read, rerender } = setup(opened(['a'], 0))
    use(new Event('pointermove'))
    setPage({ hidden: true })
    read.mockClear()
    rerender(opened(['a', 'b'], 1))
    expect(read).not.toHaveBeenCalled()
  })

  it('reads nothing as the frame shows again without the focus', () => {
    const { read, rerender } = setup(opened(['a'], 0))
    setPage({ hidden: true })
    rerender(opened(['a', 'b'], 1))
    setPage({ hidden: false })
    expect(read).not.toHaveBeenCalled()
  })

  it('reads with the focus in the frame, without any move', () => {
    isFocused = true
    const { read } = setup(opened(['a'], 1))
    expect(read).toHaveBeenCalledTimes(1)
  })
})

describe('in the tab of Microsoft Teams', () => {
  beforeEach(() => {
    window.TEAMS_TAB_ENABLED = 'true'
    Object.assign(window, { nativeInterface: {} })
    markTeamsTab()
    isFocused = false
  })
  afterEach(() => {
    delete window.TEAMS_TAB_ENABLED
    delete (window as { nativeInterface?: unknown }).nativeInterface
    sessionStorage.clear()
  })

  it('reads the room that a notification opens, the focus staying in Teams', () => {
    const { read } = setup(opened(['a'], 1))
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('reads nothing of a tab that Teams hides', () => {
    isHidden = true
    const { read } = setup(opened(['a'], 1))
    expect(read).not.toHaveBeenCalled()
  })

  it('reads what comes 30 s after the opening on the next use alone', () => {
    const { read, rerender } = setup(opened(['a'], 1))
    settle(30_000)
    read.mockClear()
    rerender(opened(['a', 'b'], 1))
    expect(read).not.toHaveBeenCalled()

    use(moveTo(31))
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('stops reading as the pointer leaves the tab for Teams', () => {
    const { read, rerender } = setup(opened(['a'], 1))
    use(moveTo(32))
    leaveWith('mouse')
    read.mockClear()
    rerender(opened(['a', 'b'], 1))
    expect(read).not.toHaveBeenCalled()
  })
})

describe('a room that shows no timeline: the card of a space', () => {
  const landing = (isLanding: boolean, unread: number): jest.Mock => {
    const markRoomAsRead = jest.fn().mockResolvedValue({ ok: true })
    renderHook(() => {
      useReadLanding(isLanding, ROOM, unread, markRoomAsRead)
    })
    return markRoomAsRead
  }

  it('reads it whole: nothing else ever could', () => {
    const markRoomAsRead = landing(true, 2)
    expect(markRoomAsRead).toHaveBeenCalledWith(ROOM, 'pointer')
  })

  it('leaves a room with a timeline to it', () => {
    expect(landing(false, 2)).not.toHaveBeenCalled()
  })

  it('has nothing to read with nothing unread', () => {
    expect(landing(true, 0)).not.toHaveBeenCalled()
  })

  it('waits for the user', () => {
    isFocused = false
    expect(landing(true, 2)).not.toHaveBeenCalled()
  })
})
