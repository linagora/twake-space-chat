/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import type { ChatApp } from '@/app/createChatApp'
import { renderWithTheme, themed } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { saveDisplayPreferences } from '../displayPreferences'
import { CallButton } from './CallEntry'
import { PipCall } from './PipCall'

/*
 * Need of 2026-11-25 (Clément): Settings › Personalization › « Pop calls out
 * into a window », off by default. On, as soon as the user starts or joins a
 * call, the call opens in its window of the system (the Document
 * Picture-in-Picture window of D618/D619). The browser opens that window
 * only during a gesture of the user (`requestWindow` needs a user
 * activation): the window is asked for within the click of « Start a call »
 * / « Join the call » of the screen before the call, before anything is
 * awaited, then the call fills it once it is up. Never inside Twake Space
 * (`/embed/`, D618), never for a call in the frame of Meet (D657: a frame
 * never moves), never where the browser has no such window.
 *
 * Contract: the choice is `popOutCalls` of the display preferences
 * (displayPreferences.ts, kept in `twake-chat.display`).
 */
type CallControls = NonNullable<ChatApp['calls']['callControls']>
const mockJoin = jest.fn<
  ReturnType<CallControls['join']>,
  Parameters<CallControls['join']>
>()
const mockLeave = jest.fn(() => Promise.resolve())
const mockTrack = jest.fn<undefined, unknown[]>()
// The room of the call the user is in, as the calls say once joined
let mockCallRoom: string | null = null
const ROOM = '!team:localhost'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), jest.fn()]
}))
jest.mock('./useCall', () => ({
  useFrameState: () => 'none',
  useCall: () => ({ peopleCount: 0, isJoined: false }),
  useIsInCall: () => false,
  useCallRoomId: () => mockCallRoom,
  joinChoice: () => ({ withMicrophone: true, withCamera: false }),
  describeCallError: (error: string) => `error:${error}`
}))
jest.mock('../chatAppContext', () => {
  const app = {
    tracking: {
      trackUiAction: (...args: unknown[]) => {
        mockTrack(...args)
      }
    },
    rooms: {
      fetchRoomList: () =>
        Promise.resolve([
          {
            room: {
              id: '!team:localhost',
              name: 'Team room',
              isEncrypted: false
            }
          }
        ])
    },
    calls: {
      callControls: {
        join: (...args: Parameters<CallControls['join']>) => mockJoin(...args),
        leave: () => mockLeave(),
        switchDevice: () => Promise.resolve(true),
        setBackgroundEffect: () => Promise.resolve(true),
        media: {
          openCameraPreview: () => Promise.resolve(null),
          tiles: () => [],
          supportsBackgroundEffect: () => Promise.resolve(false),
          backgroundEffect: () => 'none',
          fetchDevices: () => Promise.resolve({ devices: [], activeId: null })
        }
      }
    }
  }
  return { useChatApp: () => ({ accountKey: '@alice:localhost', app }) }
})
jest.mock('../useI18n', () => ({
  useI18n: () => ({
    t: (key: string, options?: { smart_count?: number }) =>
      options?.smart_count === undefined
        ? key
        : `${key}(${String(options.smart_count)})`,
    lang: 'en'
  })
}))
jest.mock('@linagora/twake-icons', () => ({ Cross: null, Icon: () => null }))
jest.mock('../lazyPanels', () => ({
  CallView: ({ roomId }: { roomId: string }) => (
    <div data-testid="call-view">{roomId}</div>
  )
}))

/** The window Chrome opens: a document of its own. */
class FakePipWindow extends EventTarget {
  readonly document = document.implementation.createHTMLDocument('call')
  closed = false
  readonly close = jest.fn(() => {
    if (this.closed) return
    this.closed = true
    pip.current = null
    this.dispatchEvent(new Event('pagehide'))
  })
}

const pip: {
  current: FakePipWindow | null
  requestWindow: jest.Mock<Promise<FakePipWindow>, unknown[]>
} = {
  current: null,
  requestWindow: jest.fn<Promise<FakePipWindow>, unknown[]>()
}

function installPictureInPicture(refuse = false): void {
  pip.current = null
  pip.requestWindow = jest.fn<Promise<FakePipWindow>, unknown[]>(() => {
    if (refuse) return Promise.reject(new DOMException('no', 'NotAllowedError'))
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
      requestWindow: (...args: unknown[]) => pip.requestWindow(...args)
    }
  })
}

function removePictureInPicture(): void {
  Reflect.deleteProperty(window, 'documentPictureInPicture')
}

const setPopOutCalls = (on: boolean): void => {
  saveDisplayPreferences({ ...({ popOutCalls: on } as object) })
}

beforeEach(() => {
  localStorage.clear()
  window.history.pushState({}, '', `/rooms/${ROOM}`)
  mockCallRoom = null
  mockTrack.mockClear()
  mockLeave.mockClear()
  mockJoin.mockReset()
  mockJoin.mockResolvedValue({ ok: true })
  installPictureInPicture()
  Object.defineProperty(navigator, 'mediaSession', {
    configurable: true,
    value: { setActionHandler: jest.fn() }
  })
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: () => Promise.reject(new Error('not here')),
      enumerateDevices: () => Promise.resolve([]),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn()
    }
  })
  window.HTMLMediaElement.prototype.play = jest.fn(() => Promise.resolve())
  window.HTMLMediaElement.prototype.pause = jest.fn()
})

afterEach(() => {
  setPopOutCalls(false)
  removePictureInPicture()
  window.history.pushState({}, '', '/')
})

/** The room header with the frame around it: the call button and PipCall. */
function renderRoom(): { rerender: () => void } {
  const client = new QueryClient()
  const tree = (): React.ReactElement =>
    withToasts(
      <QueryClientProvider client={client}>
        <CallButton roomId={ROOM} isDirect={false} />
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

/** The screen before the call, opened by the button of the header. */
async function openPreCall(): Promise<HTMLElement> {
  fireEvent.click(screen.getByRole('button', { name: 'call.start' }))
  await screen.findByRole('dialog', { name: 'Team room' })
  return screen.getByTestId('pre-call-dialog')
}

const startButton = (dialog: HTMLElement): HTMLElement =>
  within(dialog).getByRole('button', { name: 'call.start' })

/** The calls say the user is in the call of the room. */
function callIsUp(rerender: () => void): void {
  mockCallRoom = ROOM
  act(() => {
    rerender()
  })
}

describe('« Pop calls out into a window » on: starting a call from the screen before it', () => {
  it('asks the browser for the window within the click itself, before anything is awaited', async () => {
    setPopOutCalls(true)
    renderRoom()
    const dialog = await openPreCall()

    fireEvent.click(startButton(dialog))

    // Synchronously: a later task has lost the user activation of the click
    expect(pip.requestWindow).toHaveBeenCalledTimes(1)
    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
  })

  it('draws the call in that window once it is up, and the page says the call is out', async () => {
    setPopOutCalls(true)
    const { rerender } = renderRoom()
    const dialog = await openPreCall()

    fireEvent.click(startButton(dialog))
    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalled()
    })
    callIsUp(rerender)

    const opened = pip.current
    if (!opened) throw new Error('no window open')
    await waitFor(() => {
      expect(
        within(opened.document.body).getByTestId('call-view').textContent
      ).toBe(ROOM)
    })
    // One window: the one asked at the click, never a second request
    expect(pip.requestWindow).toHaveBeenCalledTimes(1)
    expect(screen.getByText('call.poppedOut')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'call.bringBack' })).toBeTruthy()
  })

  it('closes the window it asked for when the call could not be joined', async () => {
    setPopOutCalls(true)
    mockJoin.mockResolvedValue({ ok: false, error: 'token_failed' } as never)
    renderRoom()
    const dialog = await openPreCall()

    fireEvent.click(startButton(dialog))
    const opened = pip.current
    if (!opened) throw new Error('no window asked at the click')

    // No empty window left over the other tabs: the failure is told in the page
    await waitFor(() => {
      expect(opened.closed).toBe(true)
    })
    expect(await screen.findByText('error:token_failed')).toBeTruthy()
  })

  it('still joins the call in the page when the browser refuses the window', async () => {
    setPopOutCalls(true)
    installPictureInPicture(true)
    renderRoom()
    const dialog = await openPreCall()

    fireEvent.click(startButton(dialog))

    expect(pip.requestWindow).toHaveBeenCalledTimes(1)
    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(screen.queryByText('call.poppedOut')).toBeNull()
  })

  describe.each([
    [
      'refuses the window',
      () => Promise.reject(new DOMException('no', 'NotAllowedError'))
    ],
    ['answers no window', () => Promise.resolve(null)]
  ])('when the browser %s and the call then cannot be joined', (_, answer) => {
    it('tells the failure in a toast, leaves no error behind and no call out of the page', async () => {
      const unhandled: unknown[] = []
      const onUnhandled = (reason: unknown): void => {
        unhandled.push(reason)
      }
      process.on('unhandledRejection', onUnhandled)
      try {
        setPopOutCalls(true)
        pip.requestWindow.mockImplementation(answer as never)
        mockJoin.mockResolvedValue({
          ok: false,
          error: 'token_failed'
        } as never)
        renderRoom()
        const dialog = await openPreCall()

        fireEvent.click(startButton(dialog))

        expect(await screen.findByText('error:token_failed')).toBeTruthy()
        // Let the rejections still pending surface
        await act(() => new Promise(resolve => setTimeout(resolve, 0)))
        expect(unhandled).toEqual([])
        expect(screen.queryByText('call.poppedOut')).toBeNull()
      } finally {
        process.off('unhandledRejection', onUnhandled)
      }
    })
  })

  it('asks nothing when the screen is cancelled', async () => {
    setPopOutCalls(true)
    renderRoom()
    const dialog = await openPreCall()

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'common.cancel' })
    )

    expect(pip.requestWindow).not.toHaveBeenCalled()
    expect(mockJoin).not.toHaveBeenCalled()
  })
})

describe('where the call never pops out at the click', () => {
  it('« Pop calls out into a window » off (the default): no window, the call joins in the page', async () => {
    renderRoom()
    const dialog = await openPreCall()

    fireEvent.click(startButton(dialog))

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(pip.requestWindow).not.toHaveBeenCalled()
  })

  it('inside Twake Space (/embed/), even with the switch on', async () => {
    setPopOutCalls(true)
    window.history.pushState({}, '', `/embed/rooms/${ROOM}`)
    renderRoom()
    const dialog = await openPreCall()

    fireEvent.click(startButton(dialog))

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(pip.requestWindow).not.toHaveBeenCalled()
  })

  it('for a call drawn in the frame of Meet (D657), even with the switch on', async () => {
    setPopOutCalls(true)
    localStorage.setItem('twake-chat.dev.meetIframe', 'true')
    renderRoom()
    const dialog = await openPreCall()

    fireEvent.click(startButton(dialog))

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(pip.requestWindow).not.toHaveBeenCalled()
  })

  it('in a browser without the window (Firefox, Safari): the call joins in the page', async () => {
    setPopOutCalls(true)
    removePictureInPicture()
    renderRoom()
    const dialog = await openPreCall()

    fireEvent.click(startButton(dialog))

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(screen.queryByText('call.poppedOut')).toBeNull()
  })
})
