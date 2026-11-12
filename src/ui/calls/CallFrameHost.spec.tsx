/** @jest-environment jsdom */
import { act, screen } from '@testing-library/react'
import { useState, type ReactElement } from 'react'

import { createTheme } from '@linagora/twake-mui'

import { ACCESSIBLE_THEME } from '@/app/theme'
import { type FrameState } from '@/application/useCases/callFrameJoin'
import de from '@/locales/de.json'
import en from '@/locales/en.json'
import es from '@/locales/es.json'
import fr from '@/locales/fr.json'
import itLocale from '@/locales/it.json'
import ru from '@/locales/ru.json'
import vi from '@/locales/vi.json'
import { FakeCallFrame } from '@/test/fakes/FakeCallFrame'
import { renderWithTheme } from '@/test/renderWithTheme'

import { CallFrameHost } from './CallFrameHost'
import { CallFrameSlot } from './CallFrameSlot'

// The host of the call in a frame of Meet (D657): one element, mounted once
// above the routes, in which the adapter draws the iframe. The iframe never
// changes parent (moving it reloads it, which leaves the call): the host is
// `position: fixed`, laid over the slot (`CallFrameSlot`) that the room, the
// window of the call or the page of Twake Space draws where the call shows.

jest.mock('@/app/twakeSpace', () => ({ claimPage: () => undefined }))
jest.mock('../useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))

// The controls of the call, as far as the frame goes: state, room, listeners
const control: {
  state: FrameState
  roomId: string | null
  listeners: Set<() => void>
} = { state: 'none', roomId: null, listeners: new Set() }
const frame = new FakeCallFrame()
const without: { callFrame: boolean } = { callFrame: false }
jest.mock('../chatAppContext', () => ({
  useChatApp: () => ({
    accountKey: 'a',
    app: {
      callFrame: without.callFrame ? undefined : frame,
      calls: {
        callControls: {
          subscribe: (listener: () => void) => {
            control.listeners.add(listener)
            return () => control.listeners.delete(listener)
          },
          subscribeMembers: () => () => undefined,
          frameState: () => control.state,
          frameRoomId: () => control.roomId,
          currentRoomId: () => (control.state === 'in' ? control.roomId : null)
        }
      }
    }
  })
}))

function setFrame(state: FrameState, roomId: string | null = 'r'): void {
  act(() => {
    control.state = state
    control.roomId = state === 'none' ? null : roomId
    control.listeners.forEach(listener => {
      listener()
    })
  })
}

// jsdom lays nothing out: the rectangle of a slot is what the test says
const rects = new Map<string, DOMRect>()
const rectOf = (
  left: number,
  top: number,
  width: number,
  height: number
): DOMRect => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
  x: left,
  y: top,
  toJSON: () => ({})
})

/** One frame of animation: what the host does at each tick of the screen. */
const tick = (): void => {
  act(() => {
    jest.advanceTimersByTime(34)
  })
}

let attach: jest.SpyInstance

const host = (): HTMLElement => screen.getByTestId('call-frame-host')

type Where = 'room' | 'window' | 'nowhere' | 'both'

/** Where the call shows: the slot of the room, or the one of the window. */
function Sites({
  where
}: {
  where: 'room' | 'window' | 'nowhere' | 'both'
}): ReactElement {
  return (
    <>
      <CallFrameHost />
      <main>
        {where === 'room' || where === 'both' ? (
          <section data-testid="room-site">
            <CallFrameSlot layer="room" />
          </section>
        ) : null}
      </main>
      <aside>
        {where === 'window' || where === 'both' ? (
          <div data-testid="window-site">
            <CallFrameSlot layer="window" />
          </div>
        ) : null}
      </aside>
    </>
  )
}

function renderSites(initial: Where = 'room'): {
  move: (where: Where) => void
} {
  let move: (where: Where) => void = () => undefined
  function Harness(): ReactElement {
    const [where, setWhere] = useState(initial)
    move = setWhere
    return <Sites where={where} />
  }
  renderWithTheme(<Harness />)
  return {
    move: where => {
      act(() => {
        move(where)
      })
    }
  }
}

beforeEach(() => {
  jest.useFakeTimers()
  control.state = 'none'
  control.roomId = null
  control.listeners.clear()
  without.callFrame = false
  rects.clear()
  frame.container = null
  attach = jest.spyOn(frame, 'attach')
  jest
    .spyOn(Element.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: Element) {
      const site = this.closest('[data-testid$="-site"]')
      return (
        rects.get(site?.getAttribute('data-testid') ?? '') ?? rectOf(0, 0, 0, 0)
      )
    })
  rects.set('room-site', rectOf(10, 20, 300, 200))
  rects.set('window-site', rectOf(500, 60, 400, 260))
})

afterEach(() => {
  jest.useRealTimers()
})

describe('the host of the call in a frame', () => {
  it('still draws, and ends cleanly, in a build without the frame port', () => {
    without.callFrame = true
    renderSites()

    setFrame('opening')

    expect(host()).toBeTruthy()
    expect(() => {
      setFrame('none')
    }).not.toThrow()
    expect(screen.queryByTestId('call-frame-host')).toBeNull()
  })

  it('draws nothing while the call is not in a frame, and hands nothing to the frame', () => {
    renderSites()
    tick()

    expect(screen.queryByTestId('call-frame-host')).toBeNull()
    expect(attach).not.toHaveBeenCalled()
  })

  it('gives the frame an element to draw in as soon as a frame opens', () => {
    renderSites()

    setFrame('opening')

    expect(attach).toHaveBeenCalledTimes(1)
    expect(attach).toHaveBeenCalledWith(host())
  })

  it('keeps the same element, and hands it over once, when the user gets in', () => {
    renderSites()
    setFrame('opening')
    const element = host()

    setFrame('in')

    expect(host()).toBe(element)
    expect(attach).toHaveBeenCalledTimes(1)
  })

  it('takes the element back when the call ends', () => {
    renderSites()
    setFrame('in')
    const element = host()

    setFrame('none')

    expect(attach).toHaveBeenLastCalledWith(null)
    expect(element.isConnected).toBe(false)
    expect(screen.queryByTestId('call-frame-host')).toBeNull()
  })

  it('takes the element back when the frame opening is cancelled', () => {
    renderSites()
    setFrame('opening')

    setFrame('none')

    expect(attach).toHaveBeenLastCalledWith(null)
    expect(screen.queryByTestId('call-frame-host')).toBeNull()
  })

  it('gives the next call a new element', () => {
    renderSites()
    setFrame('in')
    setFrame('none')

    setFrame('opening', 's')

    expect(attach).toHaveBeenCalledTimes(3)
    expect(attach).toHaveBeenLastCalledWith(host())
  })
})

describe('the frame never changes parent', () => {
  it('stays the very same node when the call goes from its room to its window', () => {
    const { move } = renderSites('room')
    setFrame('in')
    const element = host()
    const parent = element.parentElement
    attach.mockClear()

    move('window')
    tick()

    expect(host()).toBe(element)
    expect(element.parentElement).toBe(parent)
    expect(element.isConnected).toBe(true)
    expect(attach).not.toHaveBeenCalled()
  })

  it('stays the very same node when the call goes from its window back to its room', () => {
    const { move } = renderSites('window')
    setFrame('in')
    const element = host()

    move('room')
    tick()

    expect(host()).toBe(element)
  })

  it('keeps its content: what the adapter put inside is not touched by the move', () => {
    const { move } = renderSites('room')
    setFrame('in')
    const drawn = document.createElement('iframe')
    host().appendChild(drawn)

    move('window')
    tick()
    move('room')
    tick()

    expect(host().contains(drawn)).toBe(true)
  })

  it('stays the same node while the call is nowhere, then comes back', () => {
    const { move } = renderSites('room')
    setFrame('in')
    const element = host()

    move('nowhere')
    tick()
    move('window')
    tick()

    expect(host()).toBe(element)
  })
})

describe('where the frame shows', () => {
  it('lies over its slot: fixed, at its position and its size', () => {
    renderSites('room')
    setFrame('in')

    tick()

    expect(host().style.position).toBe('fixed')
    expect(host().style.left).toBe('10px')
    expect(host().style.top).toBe('20px')
    expect(host().style.width).toBe('300px')
    expect(host().style.height).toBe('200px')
    expect(host().style.visibility).not.toBe('hidden')
  })

  it('follows its slot when it moves, with no change of state (the window of the call is dragged)', () => {
    renderSites('window')
    setFrame('in')
    tick()

    rects.set('window-site', rectOf(520, 80, 400, 260))
    tick()

    expect(host().style.left).toBe('520px')
    expect(host().style.top).toBe('80px')
  })

  it('follows its slot when it is resized', () => {
    renderSites('window')
    setFrame('in')
    tick()

    rects.set('window-site', rectOf(500, 60, 640, 360))
    tick()

    expect(host().style.width).toBe('640px')
    expect(host().style.height).toBe('360px')
  })

  it('takes the place of the slot of the window when the call goes there', () => {
    const { move } = renderSites('room')
    setFrame('in')
    tick()

    move('window')
    tick()

    expect(host().style.left).toBe('500px')
    expect(host().style.top).toBe('60px')
    expect(host().style.width).toBe('400px')
  })

  it('hides itself, still mounted and the call going on, when no slot shows it', () => {
    const { move } = renderSites('room')
    setFrame('in')
    tick()
    const element = host()

    move('nowhere')
    tick()

    expect(host()).toBe(element)
    expect(element.style.visibility).toBe('hidden')
    expect(attach).not.toHaveBeenCalledWith(null)
  })

  it('shows again when a slot comes back', () => {
    const { move } = renderSites('room')
    setFrame('in')
    move('nowhere')
    tick()

    move('window')
    tick()

    expect(host().style.visibility).not.toBe('hidden')
  })

  // A slot with no room (below 769 px the column of the call is 0 wide): the
  // host would stay visible as a 0 by 0 box, in the way of what is under it.
  it.each([
    ['no width', rectOf(10, 20, 0, 200)],
    ['no height', rectOf(10, 20, 300, 0)],
    ['neither', rectOf(0, 0, 0, 0)]
  ])('hides itself while its slot has %s', (_name, rect) => {
    renderSites('room')
    setFrame('in')
    tick()
    const element = host()

    rects.set('room-site', rect)
    tick()

    expect(host()).toBe(element)
    expect(element.style.visibility).toBe('hidden')
    expect(attach).not.toHaveBeenCalledWith(null)
  })

  it('is hidden from the first frame when its slot opens with no room', () => {
    rects.set('room-site', rectOf(0, 0, 0, 0))
    renderSites('room')

    setFrame('opening')
    tick()

    expect(host().style.visibility).toBe('hidden')
  })

  it('shows again, at the new rectangle, when its slot gets room back', () => {
    renderSites('room')
    setFrame('in')
    rects.set('room-site', rectOf(0, 0, 0, 0))
    tick()

    rects.set('room-site', rectOf(30, 40, 500, 300))
    tick()

    expect(host().style.visibility).toBe('visible')
    expect(host().style.left).toBe('30px')
    expect(host().style.width).toBe('500px')
    expect(host().style.height).toBe('300px')
  })

  it('writes nothing while the slot stays as it is, empty or not', () => {
    renderSites('room')
    setFrame('in')
    tick()
    const writes = new MutationObserver(() => undefined)
    writes.observe(host(), { attributes: true, attributeFilter: ['style'] })

    tick()
    tick()
    expect(writes.takeRecords()).toHaveLength(0)

    rects.set('room-site', rectOf(0, 0, 0, 0))
    tick()
    expect(writes.takeRecords().length).toBeGreaterThan(0)
    tick()
    tick()
    expect(writes.takeRecords()).toHaveLength(0)
    writes.disconnect()
  })

  it('is hidden while it opens with no slot yet (a phone, the band only)', () => {
    renderSites('nowhere')

    setFrame('opening')
    tick()

    expect(host().style.visibility).toBe('hidden')
    expect(attach).toHaveBeenCalledWith(host())
  })

  it('measures nothing once the call is over', () => {
    renderSites('room')
    setFrame('in')
    tick()

    setFrame('none')

    expect(jest.getTimerCount()).toBe(0)
  })
})

describe('the frame for people who cannot see it', () => {
  it('has a name: the frame of the call, in the language of the user', () => {
    renderSites('room')
    setFrame('in')

    expect(host().getAttribute('role')).toBe('region')
    expect(host().getAttribute('aria-label')).toBe('call.frameTitle')
  })

  it('has that name in the seven languages of the app', () => {
    for (const locale of [de, en, es, fr, itLocale, ru, vi]) {
      expect(typeof locale.call.frameTitle).toBe('string')
      expect(locale.call.frameTitle.trim()).not.toBe('')
    }
  })

  it('is not the slot: the slot is empty and says nothing to a reader', () => {
    renderSites('room')
    setFrame('in')

    const slot = screen.getByTestId('call-frame-slot')

    expect(slot.textContent).toBe('')
    expect(slot.getAttribute('role')).toBeNull()
  })
})

// Two places, one layer each (D657). The room: the call is part of the page,
// so under the windows of the threads (FloatingWindow, theme drawer), under
// the floating pane of the info (raised by the shell to appBar + 2, see the
// notes), over the cover of the page of Twake Space (CallCover, appBar). The
// window of the call: over the windows of the threads, UNDER the CallWindow
// (drawer + 2), whose body then lets it show and take the clicks.
describe('the layer of the frame follows its place', () => {
  const { zIndex } = createTheme(ACCESSIBLE_THEME)
  const layerOf = (): number => Number(host().style.zIndex)

  it('names its layer on the slot, for the host to read', () => {
    renderSites('room')
    expect(
      screen.getByTestId('call-frame-slot').getAttribute('data-layer')
    ).toBe('room')
  })

  it('names the layer of the window on the slot of the window', () => {
    renderSites('window')
    expect(
      screen.getByTestId('call-frame-slot').getAttribute('data-layer')
    ).toBe('window')
  })

  it('in the room, lies over the cover of the page and under the windows of the threads', () => {
    renderSites('room')
    setFrame('in')
    tick()

    expect(layerOf()).toBeGreaterThan(zIndex.appBar)
    expect(layerOf()).toBeLessThan(zIndex.drawer)
  })

  it('in the window, lies over the windows of the threads and under the window of the call', () => {
    renderSites('window')
    setFrame('in')
    tick()

    expect(layerOf()).toBeGreaterThan(zIndex.drawer)
    expect(layerOf()).toBeLessThan(zIndex.drawer + 2)
  })

  it('stays under the menus and dialogs wherever it is', () => {
    const { move } = renderSites('room')
    setFrame('in')
    tick()
    expect(layerOf()).toBeLessThan(zIndex.modal)

    move('window')
    tick()
    expect(layerOf()).toBeLessThan(zIndex.modal)
  })

  it('changes layer, as the same node, when the call goes from its room to its window and back', () => {
    const { move } = renderSites('room')
    setFrame('in')
    tick()
    const element = host()
    const inRoom = layerOf()

    move('window')
    tick()
    const inWindow = layerOf()
    move('room')
    tick()

    expect(inWindow).toBeGreaterThan(inRoom)
    expect(layerOf()).toBe(inRoom)
    expect(host()).toBe(element)
  })
})

// The code of today mounts one slot at a time (useIsCallInRoom is false once
// detached, and FloatingCall shows only a call that left its room), but a
// slot that stays mounted a frame too long, or a future site, must not send
// the frame to the wrong place: the window of the call wins, else the room.
describe('two slots at once', () => {
  it('follows the slot of the window, wherever it is in the document', () => {
    renderSites('both')
    setFrame('in')
    tick()

    expect(host().style.left).toBe('500px')
    expect(host().style.top).toBe('60px')
    expect(host().style.width).toBe('400px')
    expect(host().style.height).toBe('260px')
  })

  it('takes the layer of the window slot it follows', () => {
    renderSites('both')
    setFrame('in')
    tick()

    expect(Number(host().style.zIndex)).toBeGreaterThan(
      createTheme(ACCESSIBLE_THEME).zIndex.drawer
    )
  })

  it('goes back to the slot of the room when the window closes', () => {
    const { move } = renderSites('both')
    setFrame('in')
    tick()

    move('room')
    tick()

    expect(host().style.left).toBe('10px')
    expect(host().style.width).toBe('300px')
  })

  it('stays the same node and keeps the call', () => {
    const { move } = renderSites('both')
    setFrame('in')
    tick()
    const element = host()
    attach.mockClear()

    move('window')
    tick()

    expect(host()).toBe(element)
    expect(attach).not.toHaveBeenCalled()
  })
})

// The loop runs at each frame of the screen for the whole call. A write to a
// style asks the browser to recompute styles even with the same value, so it
// writes only what changed (the host is not React-drawn per frame, D657).
describe('the loop writes only what moved', () => {
  const WRITTEN = [
    'left',
    'top',
    'width',
    'height',
    'visibility',
    'zIndex'
  ] as const
  let writes: Record<string, number>
  // The setters of jsdom, taken before any spy: one spy per test, then restored
  const originals = Object.fromEntries(
    WRITTEN.map(name => [
      name,
      Object.getOwnPropertyDescriptor(CSSStyleDeclaration.prototype, name)
    ])
  )

  beforeEach(() => {
    writes = {}
    for (const name of WRITTEN) {
      const original = originals[name]
      if (!original?.set) throw new Error(`no setter for ${name}`)
      jest
        .spyOn(CSSStyleDeclaration.prototype, name, 'set')
        .mockImplementation(function (
          this: CSSStyleDeclaration,
          value: string
        ) {
          writes[name] = (writes[name] ?? 0) + 1
          original.set?.call(this, value)
        })
    }
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  const total = (): number =>
    Object.values(writes).reduce((sum, count) => sum + count, 0)

  it('writes nothing in the frames where nothing moved', () => {
    renderSites('room')
    setFrame('in')
    tick()
    writes = {}

    tick()
    tick()
    tick()

    expect(total()).toBe(0)
  })

  it('writes nothing in the frames where nothing moved, with no slot (hidden)', () => {
    renderSites('nowhere')
    setFrame('in')
    tick()
    writes = {}

    tick()
    tick()

    expect(total()).toBe(0)
  })

  it('writes only the left when only the left moved', () => {
    renderSites('window')
    setFrame('in')
    tick()
    writes = {}

    rects.set('window-site', rectOf(520, 60, 400, 260))
    tick()

    expect(writes).toEqual({ left: 1 })
    expect(host().style.left).toBe('520px')
  })

  it('writes only the size when only the size changed', () => {
    renderSites('window')
    setFrame('in')
    tick()
    writes = {}

    rects.set('window-site', rectOf(500, 60, 640, 360))
    tick()

    expect(writes).toEqual({ width: 1, height: 1 })
  })

  it('does not touch the visibility while the frame stays shown across a move', () => {
    renderSites('window')
    setFrame('in')
    tick()
    writes = {}

    rects.set('window-site', rectOf(520, 80, 400, 260))
    tick()

    expect(writes.visibility).toBeUndefined()
  })

  it('writes the visibility once when the slot goes and once when it comes back', () => {
    const { move } = renderSites('room')
    setFrame('in')
    tick()
    writes = {}

    move('nowhere')
    tick()
    tick()
    expect(writes).toEqual({ visibility: 1 })

    move('room')
    tick()
    tick()
    expect(writes.visibility).toBe(2)
  })
})
