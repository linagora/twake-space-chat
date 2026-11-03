/** @jest-environment jsdom */
import { act, renderHook, type RenderHookResult } from '@testing-library/react'

import { type Message } from '@/domain/message'
import { aMessage } from '@/test/builders'

import { useReadOnScreen } from './useReadOnScreen'

const ROOM = '!room:localhost'
const IN_FRAME = '/embed/rooms/room'
const ALONE = '/rooms/room'

const message = (id: string): Message => aMessage({ id, isOwn: false })

interface Shown {
  lastId: string
  unread: number
  messages: readonly Message[] | undefined
}

const opened = (ids: string[], unread: number): Shown => ({
  lastId: ids.at(-1) ?? '',
  unread,
  messages: ids.map(message)
})

let isHidden = false
let isFocused = true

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
}

function setup(
  first: Shown
): RenderHookResult<string | null, Shown> & { markRoomAsRead: jest.Mock } {
  const markRoomAsRead = jest.fn().mockResolvedValue({ ok: true })
  const hook = renderHook(
    (shown: Shown) =>
      useReadOnScreen({ roomId: ROOM, markRoomAsRead, ...shown }),
    { initialProps: first }
  )
  return { markRoomAsRead, ...hook }
}

beforeEach(() => {
  isHidden = false
  isFocused = true
  window.history.pushState(null, '', ALONE)
  jest
    .spyOn(document, 'visibilityState', 'get')
    .mockImplementation(() => (isHidden ? 'hidden' : 'visible'))
  jest.spyOn(document, 'hasFocus').mockImplementation(() => isFocused)
})

afterEach(() => {
  jest.useRealTimers()
  jest.restoreAllMocks()
})

describe('a room on screen, the page with the focus', () => {
  it('reads what is unread as the room opens', () => {
    const { markRoomAsRead } = setup(opened(['a', 'b'], 1))
    expect(markRoomAsRead).toHaveBeenCalledTimes(1)
    expect(markRoomAsRead).toHaveBeenCalledWith(ROOM, 'pointer')
  })

  it('reads a new message once', () => {
    const { markRoomAsRead, rerender } = setup(opened(['a'], 0))
    expect(markRoomAsRead).not.toHaveBeenCalled()
    rerender(opened(['a', 'b'], 1))
    rerender(opened(['a', 'b'], 1))
    expect(markRoomAsRead).toHaveBeenCalledTimes(1)
  })

  it('waits for the messages to be in', () => {
    const { markRoomAsRead } = setup({
      lastId: '',
      unread: 2,
      messages: undefined
    })
    expect(markRoomAsRead).not.toHaveBeenCalled()
  })
})

describe('the user is on something else', () => {
  it('reads nothing while another window has the focus', () => {
    const { markRoomAsRead, rerender } = setup(opened(['a'], 0))
    setPage({ focused: false })
    rerender(opened(['a', 'b'], 1))
    expect(markRoomAsRead).not.toHaveBeenCalled()
  })

  it('reads nothing while the tab is hidden', () => {
    const { markRoomAsRead, rerender } = setup(opened(['a'], 0))
    setPage({ hidden: true })
    rerender(opened(['a', 'b'], 1))
    expect(markRoomAsRead).not.toHaveBeenCalled()
  })

  it('reads nothing of a room opened in a tab in the background', () => {
    isHidden = true
    isFocused = false
    const { markRoomAsRead } = setup(opened(['a'], 1))
    expect(markRoomAsRead).not.toHaveBeenCalled()
  })

  it('reads them once the user is back', () => {
    const { markRoomAsRead, rerender } = setup(opened(['a'], 0))
    setPage({ focused: false })
    rerender(opened(['a', 'b'], 1))
    setPage({ focused: true })
    expect(markRoomAsRead).toHaveBeenCalledTimes(1)
  })

  it('still reads nothing when the tab shows again without the focus', () => {
    const { markRoomAsRead, rerender } = setup(opened(['a'], 0))
    setPage({ hidden: true, focused: false })
    rerender(opened(['a', 'b'], 1))
    setPage({ hidden: false })
    expect(markRoomAsRead).not.toHaveBeenCalled()
  })

  it('reads nothing more on coming back with nothing new', () => {
    const { markRoomAsRead } = setup(opened(['a', 'b'], 1))
    setPage({ focused: false })
    setPage({ focused: true })
    expect(markRoomAsRead).toHaveBeenCalledTimes(1)
  })
})

describe('a read that failed', () => {
  it('goes out again on the return after a refusal', async () => {
    const markRoomAsRead = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, error: 'request_failed' })
      .mockResolvedValue({ ok: true })
    renderHook(() =>
      useReadOnScreen({
        roomId: ROOM,
        markRoomAsRead,
        ...opened(['a', 'b'], 1)
      })
    )
    await act(async () => {
      await Promise.resolve()
    })
    setPage({ focused: false })
    setPage({ focused: true })
    expect(markRoomAsRead).toHaveBeenCalledTimes(2)
  })
})

describe('a read that failed late', () => {
  const settle = async (): Promise<void> => {
    await act(async () => {
      await Promise.resolve()
    })
  }

  it('does not undo a newer read that went through', async () => {
    let refuse: (result: { ok: boolean }) => void = () => undefined
    const { markRoomAsRead, rerender } = setup(opened(['a'], 0))
    markRoomAsRead.mockReturnValueOnce(
      new Promise(resolve => {
        refuse = resolve
      })
    )
    rerender(opened(['a', 'b'], 1))
    rerender(opened(['a', 'b', 'c'], 2))
    refuse({ ok: false })
    await settle()
    // A reaction: the messages change, nothing new to read
    rerender(opened(['a', 'b', 'c'], 2))
    expect(markRoomAsRead).toHaveBeenCalledTimes(2)
  })

  it('goes out again after a request that threw', async () => {
    const { markRoomAsRead, rerender } = setup(opened(['a'], 0))
    markRoomAsRead.mockRejectedValueOnce(new Error('worker gone'))
    rerender(opened(['a', 'b'], 1))
    await settle()
    await settle()
    setPage({ focused: false })
    setPage({ focused: true })
    expect(markRoomAsRead).toHaveBeenCalledTimes(2)
  })
})

describe('the « New messages » separator', () => {
  it('stays where it was as the room is read', () => {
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
    // « Mark as unread » counts one, on the message already read
    rerender(opened(['a', 'b', 'c'], 1))
    setPage({ focused: false })
    expect(result.current).toBe('a')
  })

  it('draws nothing more for what changes while the user is away', () => {
    let renders = 0
    const markRoomAsRead = jest.fn().mockResolvedValue({ ok: true })
    const { rerender } = renderHook(
      (shown: Shown) => {
        renders += 1
        return useReadOnScreen({ roomId: ROOM, markRoomAsRead, ...shown })
      },
      { initialProps: opened(['a'], 0) }
    )
    setPage({ focused: false })
    rerender(opened(['a', 'b'], 1))
    const before = renders
    // A reaction on it: other messages, unread and separator the same
    rerender(opened(['a', 'b'], 1))
    expect(renders - before).toBe(1)
  })

  it('belongs to one room', () => {
    const markRoomAsRead = jest.fn().mockResolvedValue({ ok: true })
    const { result, rerender } = renderHook(
      ({ roomId, ...shown }: Shown & { roomId: string }) =>
        useReadOnScreen({ roomId, markRoomAsRead, ...shown }),
      { initialProps: { roomId: ROOM, ...opened(['a', 'b'], 1) } }
    )
    expect(result.current).toBe('b')
    rerender({ roomId: '!other:localhost', ...opened(['x'], 0) })
    expect(result.current).toBeNull()
  })
})

// The focus of the frame of Twake Space is often in the page of Space, which
// a frame cannot see (D474): there, using the frame counts as being there
describe('in the frame of Twake Space', () => {
  // The last use outlives a mounted room: each test comes long after the last
  let now = Date.now()
  beforeEach(() => {
    window.history.pushState(null, '', IN_FRAME)
    isFocused = false
    now += 3_600_000
    jest.useFakeTimers({ now })
  })

  const use = (event: Event): void => {
    act(() => {
      window.dispatchEvent(event)
    })
  }

  it('reads nothing before the user uses the frame', () => {
    const { markRoomAsRead } = setup(opened(['a'], 1))
    expect(markRoomAsRead).not.toHaveBeenCalled()
  })

  it.each(['pointermove', 'pointerdown', 'wheel', 'keydown', 'touchstart'])(
    'reads on a %s, the focus staying in the page of Space',
    type => {
      const { markRoomAsRead } = setup(opened(['a'], 1))
      use(new Event(type))
      expect(markRoomAsRead).toHaveBeenCalledTimes(1)
    }
  )

  it('counts a use on a control that keeps its events to itself', () => {
    const { markRoomAsRead } = setup(opened(['a'], 1))
    const control = document.body.appendChild(document.createElement('button'))
    control.addEventListener('pointerdown', event => {
      event.stopPropagation()
    })
    act(() => {
      control.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    })
    control.remove()
    expect(markRoomAsRead).toHaveBeenCalledTimes(1)
  })

  it('remembers a use across a change of room', () => {
    const first = setup(opened(['a'], 0))
    use(new Event('pointermove'))
    first.unmount()
    const { markRoomAsRead } = setup(opened(['x'], 1))
    expect(markRoomAsRead).toHaveBeenCalledTimes(1)
  })

  it('stops reading as the pointer leaves the frame for the page of Space', () => {
    const { markRoomAsRead, rerender } = setup(opened(['a'], 0))
    use(new Event('pointermove'))
    act(() => {
      document.documentElement.dispatchEvent(
        Object.assign(new Event('pointerleave'), { pointerType: 'mouse' })
      )
    })
    rerender(opened(['a', 'b'], 1))
    expect(markRoomAsRead).not.toHaveBeenCalled()
    use(Object.assign(new Event('pointermove'), { screenX: 1, screenY: 1 }))
    expect(markRoomAsRead).toHaveBeenCalledTimes(1)
  })

  it('ignores a move the pointer did not make: a page moving under it', () => {
    const at = (screenX: number): Event =>
      Object.assign(new Event('pointermove'), { screenX, screenY: 5 })
    const { markRoomAsRead, rerender } = setup(opened(['a'], 0))
    use(at(10))
    act(() => {
      jest.advanceTimersByTime(30_000)
    })
    // The new message moves the page: the browser reports the same place
    use(at(10))
    rerender(opened(['a', 'b'], 1))
    expect(markRoomAsRead).not.toHaveBeenCalled()
    use(at(11))
    expect(markRoomAsRead).toHaveBeenCalledTimes(1)
  })

  it('keeps that place across a change of room', () => {
    const at = (screenX: number): Event =>
      Object.assign(new Event('pointermove'), { screenX, screenY: 7 })
    const first = setup(opened(['a'], 0))
    use(at(20))
    first.unmount()
    act(() => {
      jest.advanceTimersByTime(30_000)
    })
    const { markRoomAsRead } = setup(opened(['x'], 1))
    use(at(20))
    expect(markRoomAsRead).not.toHaveBeenCalled()
  })

  it.each(['touch', 'pen'])(
    'keeps reading after a %s lifts: it always leaves',
    pointerType => {
      const { markRoomAsRead, rerender } = setup(opened(['a'], 0))
      use(new Event('pointerdown'))
      act(() => {
        document.documentElement.dispatchEvent(
          Object.assign(new Event('pointerleave'), { pointerType })
        )
      })
      rerender(opened(['a', 'b'], 1))
      expect(markRoomAsRead).toHaveBeenCalledTimes(1)
    }
  )

  it('stops reading as the frame loses the focus, the pointer at rest on it', () => {
    isFocused = true
    const { markRoomAsRead, rerender } = setup(opened(['a'], 0))
    use(new Event('pointerdown'))
    setPage({ focused: false })
    rerender(opened(['a', 'b'], 1))
    expect(markRoomAsRead).not.toHaveBeenCalled()
  })

  it('stops listening with the room gone', () => {
    const { unmount } = setup(opened(['a'], 0))
    unmount()
    use(new Event('pointermove'))
    const { markRoomAsRead } = setup(opened(['a'], 1))
    expect(markRoomAsRead).not.toHaveBeenCalled()
  })

  it('reads what comes while the user is using it', () => {
    const { markRoomAsRead, rerender } = setup(opened(['a'], 0))
    use(new Event('pointermove'))
    act(() => {
      jest.advanceTimersByTime(29_000)
    })
    rerender(opened(['a', 'b'], 1))
    expect(markRoomAsRead).toHaveBeenCalledTimes(1)
  })

  it('stops reading 30 s after the last use', () => {
    const { markRoomAsRead, rerender } = setup(opened(['a'], 0))
    use(new Event('pointermove'))
    act(() => {
      jest.advanceTimersByTime(30_000)
    })
    rerender(opened(['a', 'b'], 1))
    expect(markRoomAsRead).not.toHaveBeenCalled()
  })

  it('reads again on the next use', () => {
    const { markRoomAsRead, rerender } = setup(opened(['a'], 0))
    use(new Event('pointermove'))
    act(() => {
      jest.advanceTimersByTime(31_000)
    })
    rerender(opened(['a', 'b'], 1))
    use(new Event('wheel'))
    expect(markRoomAsRead).toHaveBeenCalledTimes(1)
  })

  it('reads nothing of a hidden frame, even used a moment ago', () => {
    const { markRoomAsRead, rerender } = setup(opened(['a'], 0))
    use(new Event('pointermove'))
    setPage({ hidden: true })
    rerender(opened(['a', 'b'], 1))
    expect(markRoomAsRead).not.toHaveBeenCalled()
  })

  it('reads with the focus in the frame, without any move', () => {
    isFocused = true
    const { markRoomAsRead } = setup(opened(['a'], 1))
    expect(markRoomAsRead).toHaveBeenCalledTimes(1)
  })
})

describe('out of the frame', () => {
  it('never counts a move: the pointer may rest on a window left behind', () => {
    isFocused = false
    const { markRoomAsRead } = setup(opened(['a'], 1))
    act(() => {
      window.dispatchEvent(new Event('pointermove'))
    })
    expect(markRoomAsRead).not.toHaveBeenCalled()
  })
})
