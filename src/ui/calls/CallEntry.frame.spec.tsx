/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { useSyncExternalStore as mockUseSyncExternalStore } from 'react'

import { type FrameState } from '@/application/useCases/callFrameJoin'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { CallButton } from './CallEntry'

/*
 * Need of 2026-11-12 (retest in Chromium, D657, D664): starting a call in the
 * frame of Meet, the screen « Before the call » stayed open over the Leave bar
 * while the frame opened, with « Start a call » greyed. In the frame, as soon
 * as the opening starts (`frameState` is `opening`) the screen closes and the
 * bar of Chat is in reach. The native call keeps its way: the screen closes
 * when the join answers ok, and stays, with the error, when it fails.
 */
const mockFrame: { state: FrameState; listeners: Set<() => void> } = {
  state: 'none',
  listeners: new Set()
}
const mockJoin = jest.fn<Promise<unknown>, unknown[]>()
jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), jest.fn()]
}))
jest.mock('./useCall', () => ({
  useCall: () => ({ peopleCount: 0, isJoined: false }),
  useIsInCall: () => false,
  useFrameState: () =>
    mockUseSyncExternalStore(
      listener => {
        mockFrame.listeners.add(listener)
        return () => mockFrame.listeners.delete(listener)
      },
      () => mockFrame.state
    ),
  joinChoice: () => ({ withMicrophone: false, withCamera: false }),
  describeCallError: () => 'the error'
}))
jest.mock('../chatAppContext', () => {
  // One app for the whole file, as the real one is stable: a new object at
  // each render would look like another app to the screen
  const make = (): unknown => ({
    app: {
      calls: {
        callControls: {
          join: mockJoin,
          media: {
            // No camera here: the frame of Meet opens its own
            openCameraPreview: () => Promise.resolve(null),
            tiles: () => [],
            fetchDevices: () =>
              Promise.resolve({ devices: [], activeId: null }),
            supportsBackgroundEffect: () => Promise.resolve(false),
            backgroundEffect: () => 'none'
          }
        }
      }
    }
  })
  let chat: unknown
  return { useChatApp: () => (chat ??= make()) }
})
jest.mock('../useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
jest.mock('@linagora/twake-icons', () => ({ Cross: null, Icon: () => null }))

function setFrame(state: FrameState): void {
  act(() => {
    mockFrame.state = state
    mockFrame.listeners.forEach(listener => {
      listener()
    })
  })
}

async function pressStart(): Promise<void> {
  renderWithTheme(
    withToasts(
      <QueryClientProvider client={new QueryClient()}>
        <CallButton roomId="!team:localhost" isDirect={false} />
      </QueryClientProvider>
    )
  )
  fireEvent.click(screen.getByTestId('start-call'))
  fireEvent.click(await screen.findByTestId('join-call'))
  await waitFor(() => {
    expect(mockJoin).toHaveBeenCalledTimes(1)
  })
}

beforeEach(() => {
  // The camera choice a test keeps at Join (2026-11-22) stays in that test
  localStorage.clear()
  mockFrame.state = 'none'
  mockFrame.listeners.clear()
  mockJoin.mockReset()
})

describe('the screen before a call, once the call is started', () => {
  it('in the frame, closes as soon as the frame starts opening, so Leave is in reach', async () => {
    // The join answers only once the user is in: it is pending while opening
    mockJoin.mockReturnValue(new Promise(() => undefined))
    await pressStart()
    expect(screen.getByTestId('pre-call-dialog')).not.toBeNull()

    setFrame('opening')

    expect(screen.queryByTestId('pre-call-dialog')).toBeNull()
  })

  it('stays open until the opening starts: the join was only asked', async () => {
    mockJoin.mockReturnValue(new Promise(() => undefined))
    await pressStart()

    expect(screen.getByTestId('pre-call-dialog')).not.toBeNull()
    expect(screen.getByTestId('join-call').hasAttribute('disabled')).toBe(true)
  })

  it('native call: stays open while joining, closes when the join answers ok', async () => {
    let answer: (value: unknown) => void = () => undefined
    mockJoin.mockReturnValue(
      new Promise(resolve => {
        answer = resolve
      })
    )
    await pressStart()
    expect(screen.getByTestId('pre-call-dialog')).not.toBeNull()

    answer({ ok: true })

    await waitFor(() => {
      expect(screen.queryByTestId('pre-call-dialog')).toBeNull()
    })
  })

  it('native call: stays open with the error when the join fails', async () => {
    mockJoin.mockResolvedValue({ ok: false, error: 'no_permission' })
    await pressStart()

    expect(await screen.findByText('the error')).not.toBeNull()
    expect(screen.getByTestId('pre-call-dialog')).not.toBeNull()
  })

  it('is closed by Escape before the call is started', async () => {
    renderWithTheme(
      <QueryClientProvider client={new QueryClient()}>
        <CallButton roomId="!team:localhost" isDirect={false} />
      </QueryClientProvider>
    )
    fireEvent.click(screen.getByTestId('start-call'))
    const dialog = await screen.findByTestId('pre-call-dialog')

    fireEvent.keyDown(dialog, { key: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByTestId('pre-call-dialog')).toBeNull()
    })
  })
})
