/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { CallView } from './CallView'

/*
 * Need (#1115, as Meet does in its camera menu): the arrow of the camera
 * offers the background of the picture: none, light blur, strong blur, the
 * one in use checked. Only where the browser can process the camera.
 */
let mockControls: unknown
jest.mock('../chatAppContext', () => ({
  useChatApp: () => ({
    accountKey: 'a',
    app: {
      calls: { callControls: mockControls },
      rooms: { fetchMembers: () => Promise.resolve([]) }
    }
  })
}))
jest.mock('../useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))
jest.mock('../queries', () => ({
  membersQuery: () => ({ queryKey: ['m'], queryFn: () => [] })
}))
jest.mock('../PersonAvatar', () => ({ PersonAvatar: () => null }))

function fakeControls(
  options: { supported?: boolean; current?: string; accepted?: boolean } = {}
): { controls: unknown; setBackgroundEffect: jest.Mock } {
  const setBackgroundEffect = jest.fn(() =>
    Promise.resolve(options.accepted ?? true)
  )
  const controls = {
    currentRoomId: () => 'r',
    subscribe: () => () => undefined,
    toggle: jest.fn(() => Promise.resolve(true)),
    switchDevice: jest.fn(() => Promise.resolve(true)),
    setBackgroundEffect,
    isEncrypted: () => false,
    meet: () => null,
    media: {
      tiles: () => [],
      recordingMode: () => null,
      captions: () => [],
      isAudioBlocked: () => false,
      fetchDevices: () =>
        Promise.resolve({
          devices: [{ id: 'cam', label: 'Webcam' }],
          activeId: 'cam'
        }),
      supportsBackgroundEffect: () =>
        Promise.resolve(options.supported ?? true),
      backgroundEffect: () => options.current ?? 'none'
    }
  }
  return { controls, setBackgroundEffect }
}

const settle = (): Promise<void> => act(() => Promise.resolve())

async function openCameraMenu(): Promise<void> {
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <CallView roomId="r" />
    </QueryClientProvider>
  )
  await settle()
  fireEvent.click(screen.getByTestId('call-camera-menu'))
  await settle()
}

const choice = (name: string): HTMLElement =>
  screen.getByRole('menuitemradio', { name })

describe('the background of the camera, from its menu', () => {
  it('offers none, light blur and strong blur next to the cameras, none checked', async () => {
    mockControls = fakeControls().controls
    await openCameraMenu()

    expect(choice('Webcam')).toBeTruthy()
    expect(choice('call.backgroundNone').getAttribute('aria-checked')).toBe(
      'true'
    )
    expect(
      choice('call.backgroundBlurLight').getAttribute('aria-checked')
    ).toBe('false')
    expect(
      choice('call.backgroundBlurStrong').getAttribute('aria-checked')
    ).toBe('false')
  })

  it('checks the effect in use', async () => {
    mockControls = fakeControls({ current: 'blur-strong' }).controls
    await openCameraMenu()

    expect(
      choice('call.backgroundBlurStrong').getAttribute('aria-checked')
    ).toBe('true')
    expect(choice('call.backgroundNone').getAttribute('aria-checked')).toBe(
      'false'
    )
  })

  it('a click on light blur asks for it', async () => {
    const fake = fakeControls()
    mockControls = fake.controls
    await openCameraMenu()

    fireEvent.click(choice('call.backgroundBlurLight'))
    await settle()

    expect(fake.setBackgroundEffect).toHaveBeenCalledWith(
      'blur-light',
      'pointer'
    )
  })

  it('a click on none turns the effect off', async () => {
    const fake = fakeControls({ current: 'blur-light' })
    mockControls = fake.controls
    await openCameraMenu()

    fireEvent.click(choice('call.backgroundNone'))
    await settle()

    expect(fake.setBackgroundEffect).toHaveBeenCalledWith('none', 'pointer')
  })

  it('a browser that cannot process the camera: no background, the cameras stay', async () => {
    mockControls = fakeControls({ supported: false }).controls
    await openCameraMenu()

    expect(choice('Webcam')).toBeTruthy()
    expect(screen.queryByText('call.backgroundBlurLight')).toBeNull()
    expect(screen.queryByText('call.backgroundBlurStrong')).toBeNull()
  })

  it('a refused effect is said, not silent', async () => {
    mockControls = fakeControls({ accepted: false }).controls
    await openCameraMenu()

    fireEvent.click(choice('call.backgroundBlurLight'))
    await settle()

    expect(await screen.findByText('call.error.media_failed')).toBeTruthy()
  })

  it('the menu of the microphone has no background', async () => {
    mockControls = fakeControls().controls
    renderWithTheme(
      <QueryClientProvider client={new QueryClient()}>
        <CallView roomId="r" />
      </QueryClientProvider>
    )
    await settle()
    fireEvent.click(screen.getByTestId('call-microphone-menu'))
    await settle()

    expect(screen.queryByText('call.backgroundBlurLight')).toBeNull()
  })
})
