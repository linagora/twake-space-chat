/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { CallButton } from './CallEntry'

/*
 * Need of 2026-11-11 (Clément, D657, D658): the button of the room starts or
 * joins the call through the one decision of `useJoinCall`: in the frame of
 * Meet only with the switch `meetIframe` on and never under `/embed/`.
 * Switch off, the call is the one of today (the arguments are unchanged).
 */
const mockJoin = jest.fn<Promise<{ ok: true }>, unknown[]>()
jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), jest.fn()]
}))
jest.mock('./useCall', () => ({
  useFrameState: () => 'none',
  useCall: () => ({ peopleCount: 0, isJoined: false }),
  useIsInCall: () => false,
  joinChoice: () => ({ withMicrophone: true, withCamera: false }),
  describeCallError: () => ''
}))
jest.mock('../chatAppContext', () => {
  // One app for the whole file, as the real one is stable: a new object at
  // each render would look like another app to the screen
  const make = (): unknown => ({
    accountKey: 'a',
    app: {
      rooms: { fetchRoomList: () => Promise.resolve([]) },
      calls: {
        callControls: {
          join: mockJoin,
          media: {
            openCameraPreview: () =>
              Promise.resolve({
                attach: () => () => undefined,
                close: () => undefined
              }),
            fetchDevices: () =>
              Promise.resolve({ devices: [], activeId: null }),
            supportsBackgroundEffect: () => Promise.resolve(false)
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

const FLAG = 'twake-chat.dev.meetIframe'

async function startTheCall(): Promise<unknown[]> {
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <CallButton roomId="!team:localhost" isDirect={false} />
    </QueryClientProvider>
  )
  fireEvent.click(screen.getByTestId('start-call'))
  fireEvent.click(await screen.findByTestId('join-call'))
  await waitFor(() => {
    expect(mockJoin).toHaveBeenCalledTimes(1)
  })
  return mockJoin.mock.calls[0] ?? []
}

beforeEach(() => {
  localStorage.clear()
  window.history.pushState({}, '', '/rooms/!team:localhost')
  mockJoin.mockReset()
  mockJoin.mockResolvedValue({ ok: true })
})
afterEach(() => {
  window.history.pushState({}, '', '/')
})

describe('the call button of a room', () => {
  it('switch off: joins as today, not in the frame', async () => {
    const args = await startTheCall()

    // The switches of the screen are the choice (2026-11-16): microphone on,
    // and camera on by default since 2026-11-21 (reverses that point of D751)
    expect(args.slice(0, 4)).toEqual([
      '!team:localhost',
      expect.objectContaining({ withMicrophone: true, withCamera: true }),
      false,
      'pointer'
    ])
    expect(args[5]).not.toBe(true)
  })

  it('switch on: asks for the frame, with the thread of the call as before', async () => {
    localStorage.setItem(FLAG, 'true')

    const args = await startTheCall()

    expect(args[0]).toBe('!team:localhost')
    expect(args[4]).toBe('call.threadRoot')
    expect(args[5]).toBe(true)
  })

  it('switch on, page loaded under /embed/: not in the frame', async () => {
    localStorage.setItem(FLAG, 'true')
    window.history.pushState({}, '', '/embed/rooms/!team:localhost')

    const args = await startTheCall()

    expect(args[5]).not.toBe(true)
  })
})
