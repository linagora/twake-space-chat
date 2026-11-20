/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { CallButton } from './CallEntry'

/*
 * Need (#1115, Meet offers its effects before the join): the screen before the
 * call lets the user pick the background of the camera (none, light blur,
 * strong blur), kept for the join and the next calls. Only where the browser
 * can process the camera. No camera preview in v1.
 */
const mockJoin = jest.fn(() => Promise.resolve({ ok: true }))
const mockSetBackgroundEffect = jest.fn(() => Promise.resolve(true))
let mockSupported = true
let mockCurrent = 'none'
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
jest.mock('../chatAppContext', () => ({
  useChatApp: () => ({
    accountKey: 'a',
    app: {
      rooms: { fetchRoomList: () => Promise.resolve([]) },
      calls: {
        callControls: {
          join: mockJoin,
          setBackgroundEffect: mockSetBackgroundEffect,
          media: {
            fetchDevices: () =>
              Promise.resolve({ devices: [], activeId: null }),
            supportsBackgroundEffect: () => Promise.resolve(mockSupported),
            backgroundEffect: () => mockCurrent
          }
        }
      }
    }
  })
}))
jest.mock('../useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
jest.mock('@linagora/twake-icons', () => ({ Cross: null, Icon: () => null }))

async function openThePreCall(): Promise<void> {
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <CallButton roomId="!team:localhost" isDirect={false} />
    </QueryClientProvider>
  )
  fireEvent.click(screen.getByTestId('start-call'))
  await screen.findByTestId('pre-call-dialog')
}

beforeEach(() => {
  mockSupported = true
  mockCurrent = 'none'
})

describe('the screen before a call: the background of the camera', () => {
  it('offers none, light blur and strong blur, the one kept checked', async () => {
    mockCurrent = 'blur-light'
    await openThePreCall()

    const radio = (name: string): Promise<HTMLInputElement> =>
      screen.findByRole<HTMLInputElement>('radio', { name })
    expect((await radio('call.backgroundBlurLight')).checked).toBe(true)
    expect((await radio('call.backgroundNone')).checked).toBe(false)
    expect((await radio('call.backgroundBlurStrong')).checked).toBe(false)
  })

  it('a pick is kept at once, before joining', async () => {
    await openThePreCall()

    fireEvent.click(
      await screen.findByRole('radio', { name: 'call.backgroundBlurStrong' })
    )

    await waitFor(() => {
      expect(mockSetBackgroundEffect).toHaveBeenCalledWith(
        'blur-strong',
        'pointer'
      )
    })
    expect(mockJoin).not.toHaveBeenCalled()
  })

  it('a browser that cannot process the camera: no choice', async () => {
    mockSupported = false
    await openThePreCall()
    await screen.findByTestId('join-call')
    await new Promise(resolve => setTimeout(resolve, 50))

    expect(
      screen.queryByRole('radio', { name: 'call.backgroundBlurLight' })
    ).toBeNull()
    expect(screen.getByTestId('join-call')).toBeTruthy()
  })
})
