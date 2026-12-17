/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { CallButton } from './CallEntry'

const mockJoin = jest.fn(() => Promise.resolve({ ok: true }))
const mockSetBackgroundEffect = jest.fn(() => Promise.resolve(true))
let mockSupported = true
let mockCurrent = 'none'
let mockSupportGate: Promise<void> | null = null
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
  const make = (): unknown => ({
    accountKey: 'a',
    app: {
      rooms: { fetchRoomList: () => Promise.resolve([]) },
      calls: {
        callControls: {
          join: mockJoin,
          setBackgroundEffect: mockSetBackgroundEffect,
          media: {
            openCameraPreview: () =>
              Promise.resolve({
                attach: () => () => undefined,
                close: () => undefined
              }),
            fetchDevices: () =>
              Promise.resolve({ devices: [], activeId: null }),
            supportsBackgroundEffect: async () => {
              if (mockSupportGate) await mockSupportGate
              return mockSupported
            },
            backgroundEffect: () => mockCurrent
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

async function openThePreCall(): Promise<void> {
  renderWithTheme(
    withToasts(
      <QueryClientProvider client={new QueryClient()}>
        <CallButton roomId="!team:localhost" isDirect={false} />
      </QueryClientProvider>
    )
  )
  fireEvent.click(screen.getByTestId('start-call'))
  await screen.findByTestId('pre-call-dialog')
}

const tile = (): HTMLElement => screen.getByTestId('precall-preview')

async function openTheBackgroundMenu(): Promise<void> {
  fireEvent.click(
    await within(tile()).findByRole('button', { name: 'call.background' })
  )
  await screen.findByRole('menu')
}

const item = (name: string): HTMLElement =>
  screen.getByRole('menuitemradio', { name })
const isChecked = (name: string): boolean =>
  item(name).getAttribute('aria-checked') === 'true'

beforeEach(() => {
  localStorage.clear()
  mockJoin.mockClear()
  mockSetBackgroundEffect.mockReset().mockResolvedValue(true)
  mockSupported = true
  mockCurrent = 'none'
  mockSupportGate = null
})

describe('the screen before a call: the background of the camera', () => {
  it('is a button drawn in the camera tile, not radios under the pickers', async () => {
    await openThePreCall()

    const button = await within(tile()).findByRole('button', {
      name: 'call.background'
    })
    expect(button).toBe(screen.getByTestId('precall-background'))
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.queryByRole('menuitemradio')).toBeNull()
  })

  it('while the browser has not said whether it can process the camera: no button; it comes once it says yes', async () => {
    let answer: () => void = () => undefined
    mockSupportGate = new Promise<void>(resolve => {
      answer = resolve
    })
    await openThePreCall()
    await screen.findByTestId('join-call')
    await act(() => Promise.resolve())

    expect(screen.queryByTestId('precall-background')).toBeNull()

    await act(async () => {
      answer()
      await Promise.resolve()
    })
    expect(
      await within(tile()).findByRole('button', { name: 'call.background' })
    ).toBeTruthy()
  })

  it('the button says its menu is open only while it is', async () => {
    await openThePreCall()
    const button = await screen.findByTestId('precall-background')
    expect(button.getAttribute('aria-haspopup')).toBe('menu')
    expect(button.getAttribute('aria-expanded')).toBe('false')

    await openTheBackgroundMenu()
    expect(button.getAttribute('aria-expanded')).toBe('true')

    fireEvent.click(item('call.backgroundBlurLight'))
    await waitFor(() => {
      expect(screen.queryByRole('menu')).toBeNull()
    })
    expect(button.getAttribute('aria-expanded')).toBe('false')
  })

  it('its menu offers none, light blur and strong blur, the one kept checked', async () => {
    mockCurrent = 'blur-light'
    await openThePreCall()

    await openTheBackgroundMenu()

    expect(
      screen.getAllByRole('menuitemradio').map(choice => choice.textContent)
    ).toEqual([
      'call.backgroundNone',
      'call.backgroundBlurLight',
      'call.backgroundBlurStrong'
    ])
    expect(isChecked('call.backgroundBlurLight')).toBe(true)
    expect(isChecked('call.backgroundNone')).toBe(false)
    expect(isChecked('call.backgroundBlurStrong')).toBe(false)
  })

  it.each(['none', 'blur-light', 'blur-strong'])(
    'the item « %s » keeps the id of its former radio',
    async effect => {
      await openThePreCall()

      await openTheBackgroundMenu()

      expect(
        screen.getByTestId(`pre-call-background-${effect}`).getAttribute('role')
      ).toBe('menuitemradio')
    }
  )

  it('a pick is kept at once, before joining', async () => {
    await openThePreCall()
    await openTheBackgroundMenu()

    fireEvent.click(item('call.backgroundBlurStrong'))

    await waitFor(() => {
      expect(mockSetBackgroundEffect).toHaveBeenCalledWith(
        'blur-strong',
        'pointer'
      )
    })
    expect(mockSetBackgroundEffect).toHaveBeenCalledTimes(1)
    expect(mockJoin).not.toHaveBeenCalled()
    await waitFor(() => {
      expect(screen.queryByRole('menu')).toBeNull()
    })
    expect(screen.getByTestId('pre-call-dialog')).toBeTruthy()
  })

  it('a blur that is kept says nothing', async () => {
    await openThePreCall()
    await openTheBackgroundMenu()

    fireEvent.click(item('call.backgroundBlurStrong'))

    await waitFor(() => {
      expect(mockSetBackgroundEffect).toHaveBeenCalled()
    })
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(screen.queryByText('call.error.media_failed')).toBeNull()
  })

  async function pickARefusedStrongBlur(): Promise<void> {
    mockCurrent = 'blur-light'
    mockSetBackgroundEffect.mockResolvedValueOnce(false)
    await openThePreCall()
    await openTheBackgroundMenu()
    fireEvent.click(item('call.backgroundBlurStrong'))
  }

  it('a blur the browser refuses is said in a toast, the screen stays', async () => {
    await pickARefusedStrongBlur()

    const toast = await screen.findByText('call.error.media_failed')
    const dialog = screen.getByTestId('pre-call-dialog')
    expect(dialog.contains(toast)).toBe(false)
    expect(mockJoin).not.toHaveBeenCalled()
  })

  it('the toast of a refused blur is an error toast: it stays until closed', async () => {
    await pickARefusedStrongBlur()

    await screen.findByText('call.error.media_failed')
    expect(screen.getByTestId('toast-close')).toBeTruthy()
    fireEvent.click(document.body)
    await act(() => Promise.resolve())
    expect(screen.queryByText('call.error.media_failed')).not.toBeNull()
  })

  it('after a refused blur, the menu still checks the effect kept', async () => {
    await pickARefusedStrongBlur()
    await screen.findByText('call.error.media_failed')
    await waitFor(() => {
      expect(screen.queryByRole('menu')).toBeNull()
    })

    await openTheBackgroundMenu()

    expect(isChecked('call.backgroundBlurLight')).toBe(true)
    expect(isChecked('call.backgroundBlurStrong')).toBe(false)
  })

  it('a browser that cannot process the camera: no button, the tile and the join stay', async () => {
    mockSupported = false
    await openThePreCall()
    await screen.findByTestId('join-call')
    await new Promise(resolve => setTimeout(resolve, 50))

    expect(screen.queryByTestId('precall-background')).toBeNull()
    expect(screen.queryByRole('button', { name: 'call.background' })).toBeNull()
    expect(tile()).toBeTruthy()
    expect(screen.getByTestId('join-call')).toBeTruthy()
  })
})
