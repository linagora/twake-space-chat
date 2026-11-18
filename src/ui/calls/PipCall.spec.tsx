/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { type FrameState } from '@/application/useCases/callFrameJoin'
import { defaultCallWindow } from '@/domain/callWindow'
import en from '@/locales/en.json'
import fr from '@/locales/fr.json'
import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { FloatingCall } from './FloatingCall'
import { PipCall, popOutCall } from './PipCall'
import { notePlacement, useIsCallInRoom } from './callPlacement'

// The call pops out into an always-on-top window of the browser (Document
// Picture-in-Picture) when the user switches tabs, the window of D571 stays
// the base (Clément, 2026-11-09). jsdom has neither API: both are faked here.

// react-router 8 is ES modules only: the room on screen stands in for it
let mockShownRoom: string | null = 'r'
jest.mock('react-router', () => ({
  useMatch: () =>
    mockShownRoom === null ? null : { params: { roomId: mockShownRoom } },
  useNavigate: () => jest.fn()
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
  CallView: ({
    roomId,
    fills
  }: {
    roomId: string
    fills?: boolean | 'always'
  }) => (
    <div data-testid="call-view" data-fills={String(fills)}>
      {roomId}
    </div>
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

/** The window Chrome opens: a document of its own, closed by the user or by Chrome. */
class FakePipWindow extends EventTarget {
  readonly document = document.implementation.createHTMLDocument('call')
  closed = false
  readonly close = jest.fn(() => {
    // A closed window closes no more, and says nothing again
    if (this.closed) return
    this.closed = true
    pip.current = null
    this.dispatchEvent(new Event('pagehide'))
  })
}

/** Gone as in Arc (2026-11-09): closed by the browser, no `pagehide` seen. */
function vanish(opened: FakePipWindow): void {
  opened.closed = true
  pip.current = null
}

interface WindowOptions {
  width?: number
  height?: number
}
type PipHandler = (details: { action: string }) => void
type RequestWindow = jest.Mock<Promise<FakePipWindow>, [WindowOptions?]>

const pip: { current: FakePipWindow | null; requestWindow: RequestWindow } = {
  current: null,
  requestWindow: jest.fn<Promise<FakePipWindow>, [WindowOptions?]>()
}

let setActionHandler: jest.Mock<undefined, [string, PipHandler | null]>

function installPictureInPicture(): void {
  pip.current = null
  pip.requestWindow = jest.fn<Promise<FakePipWindow>, [WindowOptions?]>(() => {
    const opened = new FakePipWindow()
    pip.current = opened
    return Promise.resolve(opened)
  })
  Object.defineProperty(window, 'documentPictureInPicture', {
    configurable: true,
    value: {
      get window() {
        return pip.current
      },
      requestWindow: (options?: WindowOptions) => pip.requestWindow(options)
    }
  })
}

/** The handler of the tab switch, as Chrome holds it: the last one set. */
function pipHandler(): PipHandler | null {
  const calls = setActionHandler.mock.calls.filter(
    ([action]) => action === 'enterpictureinpicture'
  )
  return calls.at(-1)?.[1] ?? null
}

/** Chrome calls the handler: the user switched to another tab. */
async function switchTab(): Promise<void> {
  const handler = pipHandler()
  if (!handler) throw new Error('no enterpictureinpicture handler')
  await act(async () => {
    handler({ action: 'enterpictureinpicture' })
    await Promise.resolve()
  })
}

/** The PiP window as the user sees it, once open. */
async function openedWindow(): Promise<FakePipWindow> {
  const opened = await waitFor(() => {
    if (!pip.current) throw new Error('no window open')
    return pip.current
  })
  // Its document has no window of its own in jsdom: polled from the page
  await waitFor(() => within(opened.document.body).getByTestId('call-view'))
  return opened
}

async function closeByUser(opened: FakePipWindow): Promise<void> {
  await act(async () => {
    opened.close()
    await Promise.resolve()
  })
}

const client = (): QueryClient =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } })

function renderFrame(): {
  showRoom: (room: string | null) => void
  rerender: () => void
} {
  const queries = client()
  const tree = (): React.ReactElement => (
    <QueryClientProvider client={queries}>
      <FloatingCall />
      <PipCall />
      <PaneProbe />
    </QueryClientProvider>
  )
  const { rerender } = renderWithTheme(tree())
  return {
    showRoom: room => {
      mockShownRoom = room
      rerender(themed(tree()))
    },
    rerender: () => {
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
  mockTrack.mockClear()
  mockLeave.mockClear()
  setActionHandler = jest.fn<undefined, [string, PipHandler | null]>()
  Object.defineProperty(navigator, 'mediaSession', {
    configurable: true,
    value: { setActionHandler }
  })
  installPictureInPicture()
  document.documentElement.removeAttribute('data-theme')
  document.documentElement.removeAttribute('lang')
  act(() => {
    notePlacement({ shownRoomId: null, callRoomId: null })
  })
})

describe('the call popped out of the tab', () => {
  // Inside the block: runs before the unmount of Testing Library
  afterEach(async () => {
    // A window left open would keep the call out of the page for the next test
    const opened = pip.current
    if (opened) await closeByUser(opened)
  })

  it('lets the browser pop the call out while it lasts, and not after', () => {
    const { rerender } = renderFrame()
    expect(pipHandler()).toEqual(expect.any(Function))
    mockCallRoom = null
    rerender()
    expect(setActionHandler).toHaveBeenLastCalledWith(
      'enterpictureinpicture',
      null
    )
  })

  it('offers nothing to pop out without a call', () => {
    mockCallRoom = null
    renderFrame()
    expect(pipHandler()).toBeNull()
  })

  it('changes nothing in a browser without the window (Firefox, Safari)', () => {
    Reflect.deleteProperty(window, 'documentPictureInPicture')
    const { showRoom } = renderFrame()
    expect(pipHandler()).toBeNull()
    showRoom('s')
    expect(screen.getByTestId('call-window')).not.toBeNull()
  })

  it('keeps the call as it was in a browser that refuses the action', () => {
    setActionHandler.mockImplementation(() => {
      throw new TypeError('enterpictureinpicture is not a valid action')
    })
    const { showRoom } = renderFrame()
    showRoom('s')
    expect(screen.getByTestId('call-window')).not.toBeNull()
  })

  it('opens the window at the size of the window of the call', async () => {
    localStorage.setItem(
      'twake-chat:call-window',
      JSON.stringify({ x: 12, y: 34, width: 400, height: 300 })
    )
    renderFrame()
    await switchTab()
    expect(pip.requestWindow).toHaveBeenCalledTimes(1)
    expect(pip.requestWindow.mock.calls[0]?.[0]).toMatchObject({
      width: 400,
      height: 300
    })
    await openedWindow()
  })

  it('opens the window at the size of a first window of the call', async () => {
    renderFrame()
    await switchTab()
    const { width, height } = defaultCallWindow({
      width: window.innerWidth,
      height: window.innerHeight
    })
    expect(pip.requestWindow.mock.calls[0]?.[0]).toMatchObject({
      width,
      height
    })
    await openedWindow()
  })

  it('shows the call, filling the window, in the window', async () => {
    renderFrame()
    await switchTab()
    const opened = await openedWindow()
    const call = within(opened.document.body).getByTestId('call-view')
    expect(call.textContent).toBe('r')
    expect(call.getAttribute('data-fills')).toBe('always')
  })

  it('draws the call once: not in its room while it is out', async () => {
    renderFrame()
    expect(screen.getByTestId('in-room').textContent).toBe('true')
    await switchTab()
    await openedWindow()
    expect(screen.getByTestId('in-room').textContent).toBe('false')
    expect(screen.queryByTestId('call-view')).toBeNull()
    expect(screen.queryByTestId('call-window')).toBeNull()
  })

  it('draws the call once: not in its window of the page while it is out', async () => {
    const { showRoom } = renderFrame()
    showRoom('s')
    expect(screen.getByTestId('call-window')).not.toBeNull()
    await switchTab()
    await openedWindow()
    expect(screen.queryByTestId('call-window')).toBeNull()
    expect(screen.queryByTestId('call-view')).toBeNull()
  })

  it('draws no band on a phone while the call is out', async () => {
    mockNarrow = true
    const { showRoom } = renderFrame()
    showRoom('s')
    expect(screen.getByTestId('call-band')).not.toBeNull()
    await switchTab()
    await openedWindow()
    expect(screen.queryByTestId('call-band')).toBeNull()
  })

  it('goes back to its room when the window closes, the call going on', async () => {
    renderFrame()
    await switchTab()
    await closeByUser(await openedWindow())
    expect(screen.getByTestId('in-room').textContent).toBe('true')
    expect(screen.queryByTestId('call-window')).toBeNull()
    expect(mockLeave).not.toHaveBeenCalled()
  })

  it('goes back to its window of the page when the window closes', async () => {
    const { showRoom } = renderFrame()
    showRoom('s')
    await switchTab()
    await closeByUser(await openedWindow())
    expect(screen.getByTestId('call-window')).not.toBeNull()
    expect(screen.getByTestId('call-view').textContent).toBe('r')
    expect(mockLeave).not.toHaveBeenCalled()
  })

  it('pops out again at the next tab switch', async () => {
    renderFrame()
    await switchTab()
    await closeByUser(await openedWindow())
    await switchTab()
    await openedWindow()
    expect(pip.requestWindow).toHaveBeenCalledTimes(2)
  })

  it('closes the window when the call ends', async () => {
    const { rerender } = renderFrame()
    await switchTab()
    const opened = await openedWindow()
    mockCallRoom = null
    await act(async () => {
      rerender()
      await Promise.resolve()
    })
    expect(opened.close).toHaveBeenCalled()
  })

  it('opens no second window while one is open', async () => {
    renderFrame()
    await switchTab()
    await openedWindow()
    await switchTab()
    expect(pip.requestWindow).toHaveBeenCalledTimes(1)
  })

  it('leaves the page as it was when the browser refuses the window', async () => {
    pip.requestWindow = jest.fn<Promise<FakePipWindow>, [WindowOptions?]>(() =>
      Promise.reject(new DOMException('no activation', 'NotAllowedError'))
    )
    const { showRoom } = renderFrame()
    showRoom('s')
    await switchTab()
    await act(() => Promise.resolve())
    expect(screen.getByTestId('call-window')).not.toBeNull()
    expect(screen.getByTestId('call-view').textContent).toBe('r')
    expect(mockTrack).not.toHaveBeenCalledWith(
      expect.objectContaining({ change: 'popped_out' })
    )
  })

  it('looks like the page: its theme and language', async () => {
    renderFrame()
    // After the theme provider wrote its own scheme on <html>
    document.documentElement.setAttribute('data-theme', 'dark')
    document.documentElement.setAttribute('lang', 'fr')
    await switchTab()
    const opened = await openedWindow()
    const root = opened.document.documentElement
    expect(root.getAttribute('data-theme')).toBe('dark')
    expect(root.getAttribute('lang')).toBe('fr')
  })

  it('follows the theme of the page while it is open', async () => {
    renderFrame()
    document.documentElement.setAttribute('data-theme', 'light')
    await switchTab()
    const opened = await openedWindow()
    const root = opened.document.documentElement
    expect(root.getAttribute('data-theme')).toBe('light')
    // The user turns the dark mode on while the call is out
    act(() => {
      document.documentElement.setAttribute('data-theme', 'dark')
    })
    await waitFor(() => {
      expect(root.getAttribute('data-theme')).toBe('dark')
    })
  })

  it('drops what the page drops from its look while it is open', async () => {
    renderFrame()
    document.documentElement.setAttribute('data-contrast', 'more')
    try {
      await switchTab()
      const root = (await openedWindow()).document.documentElement
      expect(root.getAttribute('data-contrast')).toBe('more')
      // The user turns the high contrast off while the call is out
      act(() => {
        document.documentElement.removeAttribute('data-contrast')
      })
      await waitFor(() => {
        expect(root.hasAttribute('data-contrast')).toBe(false)
      })
    } finally {
      document.documentElement.removeAttribute('data-contrast')
    }
  })

  it('closes at once a window that opens after the call ended', async () => {
    let open: (opened: FakePipWindow) => void = () => undefined
    pip.requestWindow = jest.fn<Promise<FakePipWindow>, [WindowOptions?]>(
      () =>
        new Promise(resolve => {
          open = resolve
        })
    )
    const { rerender } = renderFrame()
    await switchTab()
    mockCallRoom = null
    rerender()
    const late = new FakePipWindow()
    await act(async () => {
      open(late)
      await Promise.resolve()
    })
    expect(late.close).toHaveBeenCalled()
    expect(within(late.document.body).queryByTestId('call-view')).toBeNull()
    expect(mockTrack).not.toHaveBeenCalledWith(
      expect.objectContaining({ change: 'popped_out' })
    )
  })

  it('takes the styles of the page, its rules and its style sheets', async () => {
    const style = document.createElement('style')
    style.textContent = '.pip-probe-rule { color: rgb(1, 2, 3); }'
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = '/static/pip-probe.css'
    document.head.append(style, link)
    try {
      renderFrame()
      await switchTab()
      const opened = await openedWindow()
      const head = opened.document.head
      expect(head.innerHTML).toContain('.pip-probe-rule')
      const links = [
        ...head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')
      ].map(({ href }) => href)
      expect(links).toContainEqual(
        expect.stringContaining('/static/pip-probe.css')
      )
    } finally {
      style.remove()
      link.remove()
    }
  })

  it('counts the pop out and the way back', async () => {
    renderFrame()
    await switchTab()
    const opened = await openedWindow()
    expect(mockTrack).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'call_window_changed',
        roomId: 'r',
        change: 'popped_out',
        // Opened by the browser at the tab switch, not by a click
        input: 'auto'
      })
    )
    await closeByUser(opened)
    expect(mockTrack).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'call_window_changed',
        roomId: 'r',
        change: 'popped_in'
      })
    )
  })
})

// Firefox 151 has the window but not the action of the tab switch, and a
// Chrome user may turn that action off: the menu of the window of the call
// (D571) pops it out by hand, into the same window (Clément, 2026-11-09).
describe('the call popped out from the menu of its window', () => {
  afterEach(async () => {
    const opened = pip.current
    if (opened) await closeByUser(opened)
  })

  const POP_OUT = { name: 'call.windowPopOut' }

  /** The call in its window of the page, its one button pressed. */
  function openMenu(): void {
    const { showRoom } = renderFrame()
    showRoom('s')
    fireEvent.click(screen.getByTestId('call-window-menu'))
  }

  async function popOutByHand(): Promise<FakePipWindow> {
    openMenu()
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', POP_OUT))
      await Promise.resolve()
    })
    return openedWindow()
  }

  it('offers to pop the call out of the tab in the menu of its window', () => {
    openMenu()
    expect(screen.getByRole('menuitem', POP_OUT)).not.toBeNull()
  })

  it('says it in the language of the user, in a few words', () => {
    expect(en.call.windowPopOut).toBe('Pop out of the tab')
    expect(fr.call.windowPopOut).toMatch(/^Sortir de l['’]onglet$/)
  })

  it('offers nothing to pop out in a browser without the window (Safari)', () => {
    Reflect.deleteProperty(window, 'documentPictureInPicture')
    openMenu()
    // The menu is open, with its other items
    expect(screen.getByTestId('call-window-expand')).not.toBeNull()
    expect(screen.queryByRole('menuitem', POP_OUT)).toBeNull()
  })

  it('asks the browser for the window at the click, the gesture it needs', async () => {
    openMenu()
    fireEvent.click(screen.getByRole('menuitem', POP_OUT))
    // Before any wait: the activation of the click is spent otherwise
    expect(pip.requestWindow).toHaveBeenCalledTimes(1)
    await openedWindow()
  })

  it('pops nothing out without a call', () => {
    mockCallRoom = null
    renderFrame()
    expect(() => {
      popOutCall('pointer')
    }).not.toThrow()
    expect(pip.requestWindow).not.toHaveBeenCalled()
  })

  it('pops nothing out when the frame of the call is not on screen', () => {
    expect(() => {
      popOutCall('pointer')
    }).not.toThrow()
    expect(pip.requestWindow).not.toHaveBeenCalled()
  })

  it('opens the window at the size of the window of the call', async () => {
    localStorage.setItem(
      'twake-chat:call-window',
      JSON.stringify({ x: 12, y: 34, width: 400, height: 300 })
    )
    await popOutByHand()
    expect(pip.requestWindow).toHaveBeenCalledTimes(1)
    expect(pip.requestWindow.mock.calls[0]?.[0]).toMatchObject({
      width: 400,
      height: 300
    })
  })

  it('shows the call there, and nowhere in the page', async () => {
    const opened = await popOutByHand()
    const call = within(opened.document.body).getByTestId('call-view')
    expect(call.textContent).toBe('r')
    expect(call.getAttribute('data-fills')).toBe('always')
    expect(screen.queryByTestId('call-window')).toBeNull()
    expect(screen.queryByTestId('call-view')).toBeNull()
    expect(screen.getByTestId('in-room').textContent).toBe('false')
  })

  it('counts the pop out as done by the pointer', async () => {
    await popOutByHand()
    expect(mockTrack).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'call_window_changed',
        roomId: 'r',
        change: 'popped_out',
        input: 'pointer'
      })
    )
  })

  it('goes back to its window of the page when the window closes, the call going on', async () => {
    await closeByUser(await popOutByHand())
    expect(screen.getByTestId('call-window')).not.toBeNull()
    expect(screen.getByTestId('call-view').textContent).toBe('r')
    expect(mockLeave).not.toHaveBeenCalled()
    expect(mockTrack).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'call_window_changed',
        roomId: 'r',
        change: 'popped_in'
      })
    )
  })

  it('pops out again from the menu once back', async () => {
    await closeByUser(await popOutByHand())
    fireEvent.click(screen.getByTestId('call-window-menu'))
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', POP_OUT))
      await Promise.resolve()
    })
    await openedWindow()
    expect(pip.requestWindow).toHaveBeenCalledTimes(2)
  })

  it('leaves the call in its window when the browser refuses the window', async () => {
    pip.requestWindow = jest.fn<Promise<FakePipWindow>, [WindowOptions?]>(() =>
      Promise.reject(new DOMException('no activation', 'NotAllowedError'))
    )
    openMenu()
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', POP_OUT))
      await Promise.resolve()
    })
    expect(pip.requestWindow).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('call-window')).not.toBeNull()
    expect(screen.getByTestId('call-view').textContent).toBe('r')
    expect(mockTrack).not.toHaveBeenCalledWith(
      expect.objectContaining({ change: 'popped_out' })
    )
  })

  it('keeps the band of a phone as it is: one tap back to the call', () => {
    mockNarrow = true
    const { showRoom } = renderFrame()
    showRoom('s')
    expect(screen.getByTestId('call-band')).not.toBeNull()
    expect(screen.queryByTestId('call-window-menu')).toBeNull()
    expect(screen.queryByRole('menuitem', POP_OUT)).toBeNull()
  })
})

// In Arc the window of the call vanished with no `pagehide`: the call went on,
// the microphone live, and showed nowhere in the page, without a way to hang
// up (Clément, 2026-11-09). While out, the page says so, always in sight, with
// the way back and the hang up; a window gone silently is noticed at the
// return to the page.
describe('the call never lost while out of the tab', () => {
  afterEach(async () => {
    const opened = pip.current
    if (opened) await closeByUser(opened)
  })

  const POPPED_OUT = 'call.poppedOut'
  const BRING_BACK = { name: 'call.bringBack' }
  const HANG_UP = { name: 'call.leave' }

  /** The call out of the tab, the room `shown` on screen. */
  async function popOutFrom(shown: string): Promise<FakePipWindow> {
    const { showRoom } = renderFrame()
    showRoom(shown)
    await switchTab()
    return openedWindow()
  }

  function expectToldOut(): void {
    expect(screen.getByText(POPPED_OUT)).not.toBeNull()
    expect(screen.getByRole('button', BRING_BACK)).not.toBeNull()
    expect(screen.getByRole('button', HANG_UP)).not.toBeNull()
  }

  async function press(name: { name: string }): Promise<void> {
    await act(async () => {
      fireEvent.click(screen.getByRole('button', name))
      await Promise.resolve()
    })
  }

  /** The tab of Chat shown or hidden, as the browser tells it. */
  function pageBecomes(state: DocumentVisibilityState): void {
    act(() => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => state
      })
      try {
        // Bubbles to the window, as in a browser
        document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
      } finally {
        Reflect.deleteProperty(document, 'visibilityState')
      }
    })
  }

  /** The user comes back to the tab of Chat, as the browser tells it. */
  function returnToPage(how: 'visibilitychange' | 'focus'): void {
    if (how === 'visibilitychange') {
      pageBecomes('visible')
      return
    }
    act(() => {
      window.dispatchEvent(new Event('focus'))
    })
  }

  it('says in the room of the call that the call goes on out of the tab', async () => {
    await popOutFrom('r')
    expectToldOut()
  })

  it('says it over another room too', async () => {
    await popOutFrom('s')
    expectToldOut()
  })

  it('says it on a phone too', async () => {
    mockNarrow = true
    await popOutFrom('s')
    expectToldOut()
  })

  it('says nothing of the sort while the call is in the page', () => {
    const { showRoom } = renderFrame()
    expect(screen.queryByText(POPPED_OUT)).toBeNull()
    showRoom('s')
    expect(screen.queryByText(POPPED_OUT)).toBeNull()
    expect(screen.queryByRole('button', BRING_BACK)).toBeNull()
  })

  it('says it in the language of the user', () => {
    for (const key of ['poppedOut', 'bringBack']) {
      expect(en.call).toHaveProperty(key, expect.stringMatching(/\S/))
      expect(fr.call).toHaveProperty(key, expect.stringMatching(/\S/))
    }
  })

  it('brings the call back into its room, closing the window', async () => {
    const opened = await popOutFrom('r')
    await press(BRING_BACK)
    expect(opened.close).toHaveBeenCalled()
    expect(screen.getByTestId('in-room').textContent).toBe('true')
    expect(screen.queryByText(POPPED_OUT)).toBeNull()
    expect(mockLeave).not.toHaveBeenCalled()
  })

  it('brings the call back into its window of the page from another room', async () => {
    await popOutFrom('s')
    await press(BRING_BACK)
    expect(screen.getByTestId('call-window')).not.toBeNull()
    expect(screen.getByTestId('call-view').textContent).toBe('r')
    expect(screen.queryByText(POPPED_OUT)).toBeNull()
  })

  it('brings the call back even when its window vanished without a word', async () => {
    vanish(await popOutFrom('s'))
    await press(BRING_BACK)
    expect(screen.getByTestId('call-window')).not.toBeNull()
    expect(screen.getByTestId('call-view').textContent).toBe('r')
    expect(screen.queryByText(POPPED_OUT)).toBeNull()
  })

  it('hangs up from the page while the call is out', async () => {
    await popOutFrom('s')
    await press(HANG_UP)
    expect(mockLeave).toHaveBeenCalledTimes(1)
    expect(mockLeave).toHaveBeenCalledWith('pointer')
  })

  it('comes back into its room when the page shows again after its window vanished', async () => {
    vanish(await popOutFrom('r'))
    returnToPage('visibilitychange')
    await waitFor(() => {
      expect(screen.getByTestId('in-room').textContent).toBe('true')
    })
    expect(screen.queryByText(POPPED_OUT)).toBeNull()
  })

  it('comes back into its window of the page when the page gets the focus after its window vanished', async () => {
    vanish(await popOutFrom('s'))
    returnToPage('focus')
    await waitFor(() => {
      expect(screen.getByTestId('call-window')).not.toBeNull()
    })
    expect(screen.getByTestId('call-view').textContent).toBe('r')
    expect(screen.queryByText(POPPED_OUT)).toBeNull()
  })

  // Arc hides the window while it is still open, and the user no longer finds
  // the call: back on the tab, the call is always back in the page, as Chrome
  // does for its own pop out (Clément, 2026-11-09).
  it('comes back into its room when the user returns to the tab, closing the window still open', async () => {
    const opened = await popOutFrom('r')
    mockTrack.mockClear()
    returnToPage('visibilitychange')
    await waitFor(() => {
      expect(screen.getByTestId('in-room').textContent).toBe('true')
    })
    expect(opened.close).toHaveBeenCalled()
    expect(pip.current).toBeNull()
    expect(screen.queryByText(POPPED_OUT)).toBeNull()
    expect(mockLeave).not.toHaveBeenCalled()
    expect(mockTrack).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'call_window_changed',
        roomId: 'r',
        change: 'popped_in',
        input: 'auto'
      })
    )
  })

  it('comes back into its window of the page when the user returns to the tab, closing the window still open', async () => {
    const opened = await popOutFrom('s')
    returnToPage('visibilitychange')
    await waitFor(() => {
      expect(screen.getByTestId('call-window')).not.toBeNull()
    })
    expect(screen.getByTestId('call-view').textContent).toBe('r')
    expect(opened.close).toHaveBeenCalled()
    expect(screen.queryByText(POPPED_OUT)).toBeNull()
  })

  it('stays out of the tab when the page is hidden', async () => {
    const opened = await popOutFrom('r')
    pageBecomes('hidden')
    expect(opened.close).not.toHaveBeenCalled()
    expect(screen.getByTestId('in-room').textContent).toBe('false')
    expectToldOut()
  })

  it('stays out of the tab when the page only gets the focus, its window open', async () => {
    const opened = await popOutFrom('r')
    returnToPage('focus')
    expect(opened.close).not.toHaveBeenCalled()
    expect(screen.getByTestId('in-room').textContent).toBe('false')
    expectToldOut()
  })

  it('stays out of the tab after a pop out from the menu while the page stays visible', async () => {
    const { showRoom } = renderFrame()
    showRoom('s')
    fireEvent.click(screen.getByTestId('call-window-menu'))
    await act(async () => {
      fireEvent.click(
        screen.getByRole('menuitem', { name: 'call.windowPopOut' })
      )
      await Promise.resolve()
    })
    const opened = await openedWindow()
    // The user clicks back from the window into the page, still visible
    returnToPage('focus')
    expect(opened.close).not.toHaveBeenCalled()
    expect(screen.queryByTestId('call-window')).toBeNull()
    expectToldOut()
  })

  /** The user detaches the call from the menu of its window (input 'pointer'). */
  async function popOutFromMenu(): Promise<FakePipWindow> {
    const { showRoom } = renderFrame()
    showRoom('s')
    fireEvent.click(screen.getByTestId('call-window-menu'))
    await act(async () => {
      fireEvent.click(
        screen.getByRole('menuitem', { name: 'call.windowPopOut' })
      )
      await Promise.resolve()
    })
    return openedWindow()
  }

  // Arc hides the tab for an instant after the menu opened the window (log of
  // Clément, 2026-11-12): the window he asked for must not vanish on return.
  it('keeps a window opened from the menu when the page is hidden then shown again', async () => {
    const opened = await popOutFromMenu()
    pageBecomes('hidden')
    pageBecomes('visible')
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 300))
    })
    expect(opened.close).not.toHaveBeenCalled()
    expect(pip.current).toBe(opened)
    expect(screen.queryByTestId('call-window')).toBeNull()
    expectToldOut()
    expect(mockLeave).not.toHaveBeenCalled()
  })

  it('closes a window popped out by the tab switch when the page is hidden then shown again', async () => {
    const opened = await popOutFrom('s')
    pageBecomes('hidden')
    pageBecomes('visible')
    await waitFor(() => {
      expect(screen.getByTestId('call-window')).not.toBeNull()
    })
    expect(opened.close).toHaveBeenCalled()
    expect(pip.current).toBeNull()
    expect(screen.getByTestId('call-view').textContent).toBe('r')
    expect(screen.queryByText(POPPED_OUT)).toBeNull()
  })

  it('brings the call back when a window opened from the menu vanished and the page is shown again', async () => {
    const opened = await popOutFromMenu()
    pageBecomes('hidden')
    vanish(opened)
    pageBecomes('visible')
    await waitFor(() => {
      expect(screen.getByTestId('call-window')).not.toBeNull()
    })
    expect(screen.getByTestId('call-view').textContent).toBe('r')
    expect(screen.queryByText(POPPED_OUT)).toBeNull()
  })

  it('still brings back a window opened from the menu with the button of the page', async () => {
    const opened = await popOutFromMenu()
    pageBecomes('hidden')
    pageBecomes('visible')
    await press(BRING_BACK)
    expect(opened.close).toHaveBeenCalled()
    expect(screen.getByTestId('call-window')).not.toBeNull()
    expect(screen.queryByText(POPPED_OUT)).toBeNull()
  })
})

// Chrome (and Arc) decide on the tab switch from the handler they hold at that
// moment: a gap, even a short one, is a tab switch that pops nothing out (D618).
describe('the handler of the tab switch through the life of a call', () => {
  afterEach(async () => {
    const opened = pip.current
    if (opened) await closeByUser(opened)
  })

  /** Same tree kept (the theme wrapper too): a render, not a remount. */
  function renderKept(): { rerender: () => void } {
    const tree = (): React.ReactElement => (
      <QueryClientProvider client={client()}>
        <PipCall />
      </QueryClientProvider>
    )
    const { rerender } = renderWithTheme(tree())
    return {
      rerender: () => {
        rerender(themed(tree()))
      }
    }
  }

  const actionCalls = (): unknown[][] =>
    setActionHandler.mock.calls.filter(
      ([action]) => action === 'enterpictureinpicture'
    )

  it('is there as soon as a call exists', () => {
    renderKept()
    expect(pipHandler()).toEqual(expect.any(Function))
  })

  it('is set again when the call is on another room, never left empty between the two', () => {
    const { rerender } = renderKept()
    setActionHandler.mockClear()
    mockCallRoom = 's'
    rerender()
    const calls = actionCalls()
    expect(calls.some(([, handler]) => handler === null)).toBe(false)
    expect(pipHandler()).toEqual(expect.any(Function))
  })

  it('pops the call of the new room out after the call moved to another room', async () => {
    const { rerender } = renderKept()
    mockCallRoom = 's'
    rerender()
    await switchTab()
    expect(pip.requestWindow).toHaveBeenCalledTimes(1)
    const opened = await openedWindow()
    expect(
      within(opened.document.body).getByTestId('call-view').textContent
    ).toBe('s')
  })

  it('is not set again by a render that changes nothing for the call', () => {
    const { rerender } = renderKept()
    const before = actionCalls().length
    rerender()
    rerender()
    expect(actionCalls()).toHaveLength(before)
  })

  it('is taken away once the call ends, and only then', () => {
    const { rerender } = renderKept()
    mockCallRoom = 's'
    rerender()
    expect(pipHandler()).toEqual(expect.any(Function))
    mockCallRoom = null
    rerender()
    expect(actionCalls().at(-1)?.[1]).toBeNull()
  })
})

// Moving or hiding the page moves the iframe of Meet, which reloads it and
// leaves the call: out of the tab is the native call only (D618, D657)
describe('the call in a frame of Meet is never popped out of the tab', () => {
  afterEach(async () => {
    const opened = pip.current
    if (opened) await closeByUser(opened)
  })

  it.each(['opening', 'in'] as const)(
    'lets the browser pop nothing out while the frame is %s: no tab switch handler',
    state => {
      mockFrame = state

      renderFrame()

      expect(pipHandler()).toBeNull()
      expect(pip.requestWindow).not.toHaveBeenCalled()
    }
  )

  it('offers no « Pop out of the tab » in the menu of the window of the call', () => {
    mockFrame = 'in'
    const { showRoom } = renderFrame()
    showRoom('s')

    fireEvent.click(screen.getByTestId('call-window-menu'))

    // The menu is open, with its other items
    expect(screen.getByTestId('call-window-expand')).not.toBeNull()
    expect(
      screen.queryByRole('menuitem', { name: 'call.windowPopOut' })
    ).toBeNull()
  })

  it('pops out again the native call that follows', () => {
    mockFrame = 'in'
    const { rerender } = renderFrame()
    expect(pipHandler()).toBeNull()

    mockFrame = 'none'
    rerender()

    expect(pipHandler()).toEqual(expect.any(Function))
  })
})
