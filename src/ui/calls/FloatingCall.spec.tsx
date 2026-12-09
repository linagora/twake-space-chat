/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, within } from '@testing-library/react'
import { Profiler } from 'react'

import { type FrameState } from '@/application/useCases/callFrameJoin'
import { EASE_DRAWER, prefersReducedMotion } from '@/ds/motion'
import { styleRulesFor } from '@/test/cssRules'
import { preferReducedMotion, transitionsOf } from '@/test/motion'
import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { FloatingCall } from './FloatingCall'
import { notePlacement, useIsCallInRoom } from './callPlacement'

// jsdom has no PointerEvent, and drops the coordinates of its fallback
class TestPointerEvent extends MouseEvent {
  pointerId = 1
}
Object.assign(window, { PointerEvent: TestPointerEvent })
Element.prototype.setPointerCapture = (): void => undefined

// react-router 8 is ES modules only: the room on screen stands in for it
let mockShownRoom: string | null = 'r'
const mockNavigate = jest.fn()
jest.mock('react-router', () => ({
  useMatch: () =>
    mockShownRoom === null ? null : { params: { roomId: mockShownRoom } },
  useNavigate: () => mockNavigate
}))
let mockCallRoom: string | null = 'r'
let mockFrame: FrameState = 'none'
jest.mock('./useCall', () => ({
  useCallRoomId: () => mockCallRoom,
  useIsInCall: (roomId: string) => mockCallRoom === roomId,
  useFrameState: () => mockFrame,
  useFrameRoomId: () => (mockFrame === 'none' ? null : mockCallRoom)
}))
const mockTrack = jest.fn()
const mockLeave = jest.fn(() => Promise.resolve())
jest.mock('../chatAppContext', () => ({
  useChatApp: () => ({
    accountKey: 'a',
    app: {
      tracking: { trackUiAction: mockTrack },
      calls: { callControls: { leave: mockLeave } },
      rooms: {
        fetchRoomList: () =>
          Promise.resolve([
            { room: { id: 'r', name: 'General', alias: '#general:hs' } }
          ])
      }
    }
  })
}))
jest.mock('../useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))
jest.mock('../lazyPanels', () => ({
  CallView: ({ roomId }: { roomId: string }) => (
    <div data-testid="call-view">{roomId}</div>
  )
}))
let mockNarrow = false
jest.mock('@linagora/twake-mui', () => ({
  ...jest.requireActual<object>('@linagora/twake-mui'),
  useMediaQuery: () => mockNarrow
}))

function PaneProbe(): React.ReactElement {
  return <output data-testid="in-room">{String(useIsCallInRoom('r'))}</output>
}

const client = (): QueryClient =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } })

function renderFrame(onRender: () => void = () => undefined): {
  showRoom: (room: string | null) => void
} {
  const queries = client()
  const tree = (): React.ReactElement => (
    <QueryClientProvider client={queries}>
      <Profiler id="floating-call" onRender={onRender}>
        <FloatingCall />
      </Profiler>
      <PaneProbe />
    </QueryClientProvider>
  )
  const { rerender } = renderWithTheme(tree())
  return {
    showRoom: room => {
      mockShownRoom = room
      rerender(themed(tree()))
    }
  }
}

beforeEach(() => {
  localStorage.clear()
  mockShownRoom = 'r'
  mockCallRoom = 'r'
  mockNarrow = false
  mockFrame = 'none'
  mockNavigate.mockClear()
  mockTrack.mockClear()
  mockLeave.mockClear()
  act(() => {
    notePlacement({ shownRoomId: null, callRoomId: null })
  })
})

describe('the call that left its room', () => {
  it('shows no window while the user stays in the room of the call', () => {
    renderFrame()
    expect(screen.queryByTestId('call-window')).toBeNull()
    expect(screen.getByTestId('in-room').textContent).toBe('true')
  })

  it('floats when the user opens another room', () => {
    const { showRoom } = renderFrame()
    showRoom('s')
    expect(screen.getByTestId('call-view').textContent).toBe('r')
    expect(screen.getByTestId('in-room').textContent).toBe('false')
  })

  it('floats over a page without a room', () => {
    const { showRoom } = renderFrame()
    showRoom(null)
    expect(screen.getByTestId('call-window')).not.toBeNull()
  })

  it('keeps floating when the user comes back, the room free', () => {
    const { showRoom } = renderFrame()
    showRoom('s')
    showRoom('r')
    expect(screen.getByTestId('call-window')).not.toBeNull()
    expect(screen.getByTestId('in-room').textContent).toBe('false')
  })

  it('goes back to the call of its room from the menu, not to a large window', () => {
    const { showRoom } = renderFrame()
    showRoom('s')
    fireEvent.click(screen.getByTestId('call-window-menu'))
    fireEvent.click(screen.getByTestId('call-window-expand'))
    expect(mockNavigate).toHaveBeenCalledWith('/rooms/r')
    showRoom('r')
    expect(screen.queryByTestId('call-window')).toBeNull()
    expect(screen.getByTestId('in-room').textContent).toBe('true')
    expect(mockTrack).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'call_window_changed',
        change: 'expanded'
      })
    )
  })

  it('counts a link by the address of the room as its room', async () => {
    const { showRoom } = renderFrame()
    await act(() => Promise.resolve())
    showRoom('#general:hs')
    await act(() => Promise.resolve())
    expect(screen.queryByTestId('call-window')).toBeNull()
    expect(screen.getByTestId('in-room').textContent).toBe('true')
  })

  it('tells the band without interrupting at each screen', () => {
    mockNarrow = true
    const { showRoom } = renderFrame()
    showRoom('s')
    expect(screen.getByTestId('call-band').getAttribute('role')).toBe('status')
  })

  it('shows nothing without a call', () => {
    mockCallRoom = null
    const { showRoom } = renderFrame()
    showRoom('s')
    expect(screen.queryByTestId('call-window')).toBeNull()
  })

  it('remembers where the menu put it', () => {
    const { showRoom } = renderFrame()
    showRoom('s')
    fireEvent.click(screen.getByTestId('call-window-menu'))
    fireEvent.click(screen.getByTestId('call-window-top-left'))
    expect(screen.getByTestId('call-window').style.left).toBe('0px')
    expect(screen.getByTestId('call-window').style.top).toBe('0px')
    expect(
      JSON.parse(localStorage.getItem('twake-chat:call-window') ?? '{}')
    ).toMatchObject({ x: 0, y: 0 })
  })

  it('starts where it was last left', () => {
    localStorage.setItem(
      'twake-chat:call-window',
      JSON.stringify({ x: 12, y: 34, width: 400, height: 300 })
    )
    const { showRoom } = renderFrame()
    showRoom('s')
    const { style } = screen.getByTestId('call-window')
    expect([style.left, style.top, style.width, style.height]).toEqual([
      '12px',
      '34px',
      '400px',
      '300px'
    ])
  })

  it('is a band on a phone, a press away from the call', () => {
    mockNarrow = true
    const { showRoom } = renderFrame()
    showRoom('s')
    expect(screen.queryByTestId('call-window')).toBeNull()
    fireEvent.click(screen.getByTestId('call-band-expand'))
    expect(mockNavigate).toHaveBeenCalledWith('/rooms/r')
  })
})

// D571: dragged and resized freely up to the edges of the screen (jsdom:
// 1024 × 768), its menu the corners, the sizes and « Full screen »
describe('the call window under the pointer', () => {
  const SCREEN = { width: 1024, height: 768 }
  const START = { x: 200, y: 150, width: 420, height: 340 }

  /** Where the window shows: its place plus any shift of a transform. */
  function shown(): typeof START {
    const { style } = screen.getByTestId('call-window')
    const px = (value: string): number => parseFloat(value || '0')
    const shift =
      /translate(?:3d)?\(\s*([-\d.]+)px(?:\s*,\s*([-\d.]+)px)?/.exec(
        style.transform
      )
    const [tx = 0, ty = 0] = (style.translate || '0px 0px').split(/\s+/).map(px)
    return {
      x: px(style.left) + (shift ? px(shift[1] ?? '0') : 0) + tx,
      y: px(style.top) + (shift ? px(shift[2] ?? '0') : 0) + ty,
      width: px(style.width),
      height: px(style.height)
    }
  }

  const kept = (): unknown =>
    JSON.parse(localStorage.getItem('twake-chat:call-window') ?? 'null')

  function floating(onRender?: () => void): void {
    localStorage.setItem('twake-chat:call-window', JSON.stringify(START))
    renderFrame(onRender).showRoom('s')
    expect(shown()).toEqual(START)
  }

  /** Presses `element`, moves `steps` times by (dx, dy), lets go. */
  function pull(
    element: HTMLElement,
    steps: number,
    dx: number,
    dy: number,
    between?: (step: number) => void
  ): void {
    fireEvent.pointerDown(element, { button: 0, clientX: 500, clientY: 400 })
    for (let step = 1; step <= steps; step += 1) {
      fireEvent.pointerMove(element, {
        buttons: 1,
        clientX: 500 + step * dx,
        clientY: 400 + step * dy
      })
      between?.(step)
    }
    fireEvent.pointerUp(element)
  }

  it('follows the pointer by its bar, and stays where it was let go', () => {
    floating()
    pull(screen.getByTestId('call-window-bar'), 10, 3, -2, step => {
      // While dragged, under the pointer
      expect(shown()).toMatchObject({
        x: START.x + step * 3,
        y: START.y - step * 2
      })
    })
    const end = { ...START, x: START.x + 30, y: START.y - 20 }
    expect(shown()).toEqual(end)
    expect(kept()).toEqual(end)
    expect(mockTrack).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'call_window_changed', change: 'moved' })
    )
  })

  it('stops at the edge of the screen, wherever the pointer goes', () => {
    floating()
    pull(screen.getByTestId('call-window-bar'), 5, -200, 200)
    const end = { ...START, x: 0, y: SCREEN.height - START.height }
    expect(shown()).toEqual(end)
    expect(kept()).toEqual(end)
  })

  it('grows by its bottom right corner, up to the edge of the screen', () => {
    floating()
    pull(screen.getByTestId('call-window-edge-se'), 4, 10, 5, step => {
      expect(shown()).toEqual({
        ...START,
        width: START.width + step * 10,
        height: START.height + step * 5
      })
    })
    expect(kept()).toEqual({ ...START, width: 460, height: 360 })
    pull(screen.getByTestId('call-window-edge-se'), 3, 400, 400)
    const end = {
      ...START,
      width: SCREEN.width - START.x,
      height: SCREEN.height - START.y
    }
    expect(shown()).toEqual(end)
    expect(kept()).toEqual(end)
    expect(mockTrack).toHaveBeenCalledWith(
      expect.objectContaining({ change: 'resized' })
    )
  })

  it('grows by its top left corner, its other corner in place', () => {
    floating()
    pull(screen.getByTestId('call-window-edge-nw'), 5, -6, -4)
    const end = { x: 170, y: 130, width: 450, height: 360 }
    expect(shown()).toEqual(end)
    expect(kept()).toEqual(end)
  })

  it('keeps the last place when the system takes the pointer away', () => {
    floating()
    const bar = screen.getByTestId('call-window-bar')
    fireEvent.pointerDown(bar, { button: 0, clientX: 500, clientY: 400 })
    fireEvent.pointerMove(bar, { buttons: 1, clientX: 540, clientY: 420 })
    fireEvent.pointerCancel(bar)
    const end = { ...START, x: 240, y: 170 }
    expect(shown()).toEqual(end)
    expect(kept()).toEqual(end)
  })

  // The browser may never say the button went up (Chromium, an alert() open at
  // that moment): it only takes the capture back, at the next free move
  describe.each(['call-window-edge-se', 'call-window-bar'])(
    'when the release of the button is never heard (%s)',
    part => {
      function pullWithoutRelease(): {
        element: HTMLElement
        letGo: ReturnType<typeof shown>
      } {
        floating()
        const element = screen.getByTestId(part)
        fireEvent.pointerDown(element, {
          button: 0,
          clientX: 500,
          clientY: 400
        })
        fireEvent.pointerMove(element, {
          buttons: 1,
          clientX: 530,
          clientY: 420
        })
        const letGo = shown()
        expect(letGo).not.toEqual(START)
        fireEvent.lostPointerCapture(element)
        return { element, letGo }
      }

      it('stays as it was under a pointer with no button pressed', () => {
        const { element, letGo } = pullWithoutRelease()

        fireEvent.pointerMove(element, {
          buttons: 0,
          clientX: 560,
          clientY: 440
        })

        expect(shown()).toEqual(letGo)
      })

      it('starts the next pull from where it shows', () => {
        const { element, letGo } = pullWithoutRelease()

        pull(element, 1, 1, 1)

        const isMove = part === 'call-window-bar'
        expect(shown()).toEqual(
          isMove
            ? { ...letGo, x: letGo.x + 1, y: letGo.y + 1 }
            : { ...letGo, width: letGo.width + 1, height: letGo.height + 1 }
        )
      })
    }
  )

  it('goes to a corner from its menu', () => {
    floating()
    fireEvent.click(screen.getByRole('button', { name: 'call.windowMenu' }))
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'call.windowBottomRight' })
    )
    expect(shown()).toEqual({
      ...START,
      x: SCREEN.width - START.width,
      y: SCREEN.height - START.height
    })
    expect(kept()).toEqual(shown())
  })

  // D34: a window that changes corner from its menu glides there, by
  // `transform` alone (never `left` or `top`, which lay the page out again),
  // in 250 ms on the curve of a drawer. Dragged by the hand, it follows the
  // pointer and nothing eases it.
  describe('its motion', () => {
    const dialog = (): HTMLElement => screen.getByTestId('call-window')
    const matchMedia = window.matchMedia
    afterEach(() => {
      window.matchMedia = matchMedia
    })

    /** What still plays on the window once the reader's setting is read:
     * the transitions of its style, unless « reduce motion » cuts them. */
    const playing = (): ReturnType<typeof transitionsOf> => {
      const cut = styleRulesFor(true).some(
        rule =>
          /transition(-duration)?:\s*(none|0)/.test(rule.cssText) &&
          rule.selectorText.split(',').some(selector => {
            try {
              return dialog().matches(selector.trim())
            } catch {
              return false
            }
          })
      )
      return prefersReducedMotion() && cut ? [] : transitionsOf(dialog())
    }

    const toBottomRight = (): void => {
      fireEvent.click(screen.getByRole('button', { name: 'call.windowMenu' }))
      fireEvent.click(
        screen.getByRole('menuitem', { name: 'call.windowBottomRight' })
      )
    }

    it('glides to the corner by transform alone, in 250 ms', () => {
      floating()

      toBottomRight()

      expect(playing()).toEqual([
        { property: 'transform', ms: 250, easing: EASE_DRAWER }
      ])
    })

    it('has nothing to ease while it is dragged by hand', () => {
      floating()
      toBottomRight()
      const bar = screen.getByTestId('call-window-bar')

      fireEvent.pointerDown(bar, { button: 0, clientX: 500, clientY: 400 })
      fireEvent.pointerMove(bar, { buttons: 1, clientX: 450, clientY: 380 })

      expect(playing()).toEqual([])
      fireEvent.pointerUp(bar)
    })

    it('glides again to the next corner, after a drag', () => {
      floating()
      pull(screen.getByTestId('call-window-bar'), 3, 2, 2)

      toBottomRight()

      expect(playing().map(({ property }) => property)).toEqual(['transform'])
    })

    it('starts from where it stood: old place minus new place, on both axes', () => {
      floating()
      const seen: string[] = []
      const proto = Object.getPrototypeOf(dialog().style) as object
      const real = Object.getOwnPropertyDescriptor(proto, 'transform')
      if (!real) throw new Error('no transform property on the style prototype')
      Object.defineProperty(proto, 'transform', {
        ...real,
        set(value: string) {
          seen.push(value)
          real.set?.call(this, value)
        }
      })
      try {
        toBottomRight()
      } finally {
        Object.defineProperty(proto, 'transform', real)
      }

      // From (200, 150) to (604, 428)
      expect(seen).toContain('translate(-404px, -278px)')
    })

    it('sets no glide at all for a reader who prefers reduced motion', () => {
      preferReducedMotion(true)
      floating()

      toBottomRight()

      expect(dialog().style.transition).toBe('')
    })

    it('goes at once for a reader who prefers reduced motion', () => {
      preferReducedMotion(true)
      floating()

      toBottomRight()

      expect(playing()).toEqual([])
      // Still there, in the corner
      expect(shown()).toMatchObject({
        x: SCREEN.width - START.width,
        y: SCREEN.height - START.height
      })
    })
  })

  it('offers full screen and the four corners in its menu, no size', () => {
    floating()
    fireEvent.click(screen.getByRole('button', { name: 'call.windowMenu' }))
    for (const name of [
      'call.windowExpand',
      'call.windowTopLeft',
      'call.windowTopRight',
      'call.windowBottomLeft',
      'call.windowBottomRight'
    ]) {
      expect(screen.getByRole('menuitem', { name })).not.toBeNull()
    }
    for (const name of [
      'call.windowSmall',
      'call.windowMedium',
      'call.windowLarge'
    ]) {
      expect(screen.queryByRole('menuitem', { name })).toBeNull()
    }
  })

  it('a drag after the menu starts from where the menu put it', () => {
    floating()
    fireEvent.click(screen.getByRole('button', { name: 'call.windowMenu' }))
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'call.windowTopLeft' })
    )
    pull(screen.getByTestId('call-window-bar'), 2, 25, 15)
    expect(shown()).toEqual({ ...START, x: 50, y: 30 })
  })

  it('draws nothing again while it follows the pointer (60 moves)', () => {
    let commits = 0
    floating(() => {
      commits += 1
    })
    const bar = screen.getByTestId('call-window-bar')
    fireEvent.pointerDown(bar, { button: 0, clientX: 500, clientY: 400 })
    const before = commits
    for (let step = 1; step <= 60; step += 1) {
      fireEvent.pointerMove(bar, {
        buttons: 1,
        clientX: 500 + step,
        clientY: 400 + step
      })
    }
    const duringMoves = commits - before
    // Still under the pointer, though React drew nothing
    expect(shown()).toEqual({ ...START, x: 260, y: 210 })
    fireEvent.pointerUp(bar)
    expect(shown()).toEqual({ ...START, x: 260, y: 210 })
    expect(kept()).toEqual({ ...START, x: 260, y: 210 })
    expect(duringMoves).toBeLessThanOrEqual(1)
  })

  it('draws nothing again while it is resized (60 moves)', () => {
    let commits = 0
    floating(() => {
      commits += 1
    })
    const edge = screen.getByTestId('call-window-edge-se')
    fireEvent.pointerDown(edge, { button: 0, clientX: 500, clientY: 400 })
    const before = commits
    for (let step = 1; step <= 60; step += 1) {
      fireEvent.pointerMove(edge, {
        buttons: 1,
        clientX: 500 + step,
        clientY: 400 + step
      })
    }
    const duringMoves = commits - before
    expect(shown()).toEqual({ ...START, width: 480, height: 400 })
    fireEvent.pointerUp(edge)
    expect(shown()).toEqual({ ...START, width: 480, height: 400 })
    expect(kept()).toEqual({ ...START, width: 480, height: 400 })
    expect(duringMoves).toBeLessThanOrEqual(1)
  })
})

describe('the call in a frame of Meet, over the other screens (D657, D571)', () => {
  it('keeps the native view in its window while the call is not in a frame', () => {
    const { showRoom } = renderFrame()
    showRoom('s')

    expect(screen.getByTestId('call-view')).not.toBeNull()
    expect(screen.queryByTestId('call-frame-slot')).toBeNull()
  })

  it.each(['opening', 'in'] as const)(
    'holds the slot of the frame in its window, never the native view, while the frame is %s',
    state => {
      mockFrame = state
      const { showRoom } = renderFrame()
      showRoom('s')

      expect(
        screen
          .getByTestId('call-window')
          .querySelector('[data-testid="call-frame-slot"]')
      ).not.toBeNull()
      expect(screen.queryByTestId('call-view')).toBeNull()
    }
  )

  it('draws no slot on a phone: the band alone, the call going on', () => {
    mockFrame = 'in'
    mockNarrow = true
    const { showRoom } = renderFrame()
    showRoom('s')

    expect(screen.getByTestId('call-band')).not.toBeNull()
    expect(screen.queryByTestId('call-frame-slot')).toBeNull()
    expect(screen.queryByTestId('call-view')).toBeNull()
  })

  it('keeps the same slot element while the window is dragged, the frame follows it', () => {
    mockFrame = 'in'
    const { showRoom } = renderFrame()
    showRoom('s')
    const slot = screen.getByTestId('call-frame-slot')

    const bar = screen.getByTestId('call-window-bar')
    fireEvent.pointerDown(bar, { button: 0, clientX: 200, clientY: 200 })
    fireEvent.pointerMove(bar, { buttons: 1, clientX: 150, clientY: 200 })
    fireEvent.pointerUp(bar)

    expect(screen.getByTestId('call-frame-slot')).toBe(slot)
  })
})

describe('the window over a frame of Meet: its layer and its body', () => {
  const body = (): HTMLElement => {
    const slot = screen.getByTestId('call-frame-slot')
    const parent = slot.parentElement
    if (!parent) throw new Error('the slot has no body')
    return parent
  }
  const isClear = (value: string): boolean =>
    ['', 'transparent', 'rgba(0, 0, 0, 0)'].includes(value)

  it('tells the host that its slot is the one of the window', () => {
    mockFrame = 'in'
    const { showRoom } = renderFrame()
    showRoom('s')

    expect(
      screen.getByTestId('call-frame-slot').getAttribute('data-layer')
    ).toBe('window')
  })

  it.each(['opening', 'in'] as const)(
    'lets the frame under it show and take the clicks while the frame is %s',
    state => {
      mockFrame = state
      const { showRoom } = renderFrame()
      showRoom('s')

      const root = screen.getByTestId('call-window')
      expect(isClear(getComputedStyle(root).backgroundColor)).toBe(true)
      expect(getComputedStyle(root).pointerEvents).toBe('none')
      expect(getComputedStyle(body()).pointerEvents).toBe('none')
    }
  )

  it('keeps its bar and its menu its own while the frame shows through', () => {
    mockFrame = 'in'
    const { showRoom } = renderFrame()
    showRoom('s')

    expect(
      getComputedStyle(screen.getByTestId('call-window-bar')).pointerEvents
    ).toBe('auto')
    expect(
      getComputedStyle(screen.getByTestId('call-window-menu')).pointerEvents
    ).toBe('auto')
  })

  it('keeps its dark body and its clicks with the native view of the call', () => {
    const { showRoom } = renderFrame()
    showRoom('s')

    const root = screen.getByTestId('call-window')
    expect(isClear(getComputedStyle(root).backgroundColor)).toBe(false)
    expect(getComputedStyle(root).pointerEvents).not.toBe('none')
  })
})

// The call drawn by the page of Meet in a frame (D657) has no controls of
// Chat: the page of Meet draws its own, and its button can be out of sight in
// a small window. Chat draws a way out beside the frame, never over it.
describe('hanging up a call in a frame of Meet from the window and the band', () => {
  beforeEach(() => {
    mockFrame = 'in'
  })

  it('the window offers Leave, named and pressable, which ends the call', () => {
    const { showRoom } = renderFrame()
    showRoom('s')

    const leave = within(screen.getByTestId('call-window')).getByRole(
      'button',
      { name: 'call.leave' }
    )
    fireEvent.click(leave)

    expect(mockLeave).toHaveBeenCalledTimes(1)
    expect(mockLeave).toHaveBeenCalledWith('pointer')
  })

  it('the window offers no Detach: it is already detached', () => {
    const { showRoom } = renderFrame()
    showRoom('s')

    expect(screen.queryByTestId('call-detach')).toBeNull()
  })

  it('the window offers Leave while the frame is still opening (a way out of a join that hangs)', () => {
    mockFrame = 'opening'
    const { showRoom } = renderFrame()
    showRoom('s')

    expect(screen.getByTestId('leave-call')).not.toBeNull()
  })

  it('the window keeps its way back to the room', () => {
    const { showRoom } = renderFrame()
    showRoom('s')

    fireEvent.click(screen.getByTestId('call-window-menu'))
    fireEvent.click(screen.getByTestId('call-window-expand'))

    expect(mockNavigate).toHaveBeenCalledWith('/rooms/r')
    expect(mockLeave).not.toHaveBeenCalled()
  })

  it('the band on a phone offers Leave beside Expand', () => {
    mockNarrow = true
    const { showRoom } = renderFrame()
    showRoom('s')

    const band = screen.getByTestId('call-band')
    expect(
      within(band).getByRole('button', { name: 'call.leave' })
    ).not.toBeNull()
    expect(
      within(band).getByRole('button', { name: 'call.bandExpand' })
    ).not.toBeNull()
  })

  it('Leave on the band ends the call and does not expand it', () => {
    mockNarrow = true
    const { showRoom } = renderFrame()
    showRoom('s')

    fireEvent.click(screen.getByTestId('leave-call'))

    expect(mockLeave).toHaveBeenCalledTimes(1)
    expect(mockLeave).toHaveBeenCalledWith('pointer')
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('Expand on the band still goes back to the room, without leaving', () => {
    mockNarrow = true
    const { showRoom } = renderFrame()
    showRoom('s')

    fireEvent.click(screen.getByTestId('call-band-expand'))

    expect(mockNavigate).toHaveBeenCalledWith('/rooms/r')
    expect(mockLeave).not.toHaveBeenCalled()
  })

  it('the native call changes nothing: its band keeps Expand alone and its window gets no bar of Chat', () => {
    mockFrame = 'none'
    mockNarrow = true
    const { showRoom } = renderFrame()
    showRoom('s')
    expect(screen.queryByTestId('leave-call')).toBeNull()
  })
})
