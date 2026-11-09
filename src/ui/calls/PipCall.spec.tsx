/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, screen, waitFor, within } from '@testing-library/react'

import { defaultCallWindow } from '@/domain/callWindow'
import { renderWithTheme } from '@/test/renderWithTheme'

import { FloatingCall } from './FloatingCall'
import { PipCall } from './PipCall'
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
jest.mock('./useCall', () => ({
  useCallRoomId: () => mockCallRoom,
  useIsInCall: (roomId: string) => mockCallRoom === roomId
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
  readonly close = jest.fn(() => {
    pip.current = null
    this.dispatchEvent(new Event('pagehide'))
  })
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
      rerender(tree())
    },
    rerender: () => {
      rerender(tree())
    }
  }
}

beforeEach(() => {
  localStorage.clear()
  mockShownRoom = 'r'
  mockCallRoom = 'r'
  mockNarrow = false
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
        change: 'popped_out'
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
