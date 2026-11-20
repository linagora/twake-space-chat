/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import type { ChatApp } from '@/app/createChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { CallButton } from './CallEntry'

/*
 * Need of 2026-11-16 (Clément, option B, the pre-join of Google Meet): the
 * screen before a call has the room name as its title, who is in the call,
 * that the call is encrypted (D430), a camera preview with a microphone and a
 * camera switch (microphone ON and camera OFF when it opens: decision of
 * 2026-11-16, what the call does today once it shows), the pickers of microphone, camera and speaker, « Start a
 * call » / « Join the call (N) » and « Cancel ». What the switches say is what
 * `join` receives; a device picked reaches the call through `switchDevice`
 * (D570, D573) once the call is joined; the preview never keeps the camera on
 * after the screen closed or the call was joined; an error is a toast.
 *
 * Contract the author must follow (names are free where not listed):
 * - the room name and its encryption come from `app.rooms.fetchRoomList`;
 * - the switches are buttons (`aria-pressed`) named `call.microphone` and
 *   `call.camera`; the microphone is on and the camera off when the screen
 *   opens; the browser is asked for nothing at opening, the camera only when
 *   the user turns it on; the microphone switch is a flag, it opens no
 *   stream in the screen;
 * - `join` gets the switches as `withMicrophone` / `withCamera`, not
 *   `joinChoice()`; CallView does not ask for the microphone again
 *   (CallView.micChoice.spec.tsx);
 * - the pickers are native selects named `call.microphoneDevice`,
 *   `call.cameraDevice` and `call.speakerDevice`, filled by
 *   `controls.media.fetchDevices(kind)`; no speaker picker without a speaker;
 * - the encryption line is the key `call.preCall.encrypted`, the refused
 *   camera the key `call.preCall.cameraRefused`; « Cancel » is `common.cancel`;
 * - the preview is a <video> fed by the stream of `getUserMedia`.
 */
type CallControls = NonNullable<ChatApp['calls']['callControls']>
const mockJoin = jest.fn<
  ReturnType<CallControls['join']>,
  Parameters<CallControls['join']>
>()
const mockSwitchDevice = jest.fn()
let mockCall = { peopleCount: 0, isJoined: false }
let mockRoom = { id: '!team:localhost', name: 'Team room', isEncrypted: false }
let mockDevices: Record<
  string,
  { devices: { id: string; label: string }[]; activeId: string | null }
> = {}
let mockFetchDevicesFails = false
let mockNoControls = false

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), jest.fn()]
}))
jest.mock('./useCall', () => ({
  useFrameState: () => 'none',
  useCall: () => mockCall,
  useIsInCall: () => false,
  joinChoice: () => ({ withMicrophone: true, withCamera: false }),
  describeCallError: (error: string) => `error:${error}`
}))
jest.mock('../chatAppContext', () => ({
  useChatApp: () => ({
    accountKey: '@alice:localhost',
    app: {
      rooms: {
        fetchRoomList: () => Promise.resolve([{ room: mockRoom }])
      },
      calls: {
        callControls: mockNoControls
          ? undefined
          : {
              join: mockJoin,
              switchDevice: mockSwitchDevice,
              setBackgroundEffect: () => Promise.resolve(true),
              media: {
                tiles: () => [],
                supportsBackgroundEffect: () => Promise.resolve(false),
                backgroundEffect: () => 'none',
                fetchDevices: (kind: string) =>
                  mockFetchDevicesFails
                    ? Promise.reject(new Error('no devices'))
                    : Promise.resolve(
                        mockDevices[kind] ?? { devices: [], activeId: null }
                      )
              }
            }
      }
    }
  })
}))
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

// The browser: a camera that lights up while a track lives
interface FakeTrack {
  kind: string
  stop: jest.Mock
}
// jsdom has no MediaStream: the fake offers the three reads the preview makes
interface FakeStream {
  getTracks: () => FakeTrack[]
  getVideoTracks: () => FakeTrack[]
  getAudioTracks: () => FakeTrack[]
}
let streams: { stream: FakeStream; tracks: FakeTrack[] }[] = []
let mockGetUserMedia: jest.Mock
let cameraGate: Promise<void> | null = null
let cameraRefused = false

function fakeStream(): { stream: FakeStream; tracks: FakeTrack[] } {
  const tracks: FakeTrack[] = [{ kind: 'video', stop: jest.fn() }]
  const stream: FakeStream = {
    getTracks: () => tracks,
    getVideoTracks: () => tracks,
    getAudioTracks: () => []
  }
  return { stream, tracks }
}

const liveTracks = (): number =>
  streams.flatMap(s => s.tracks).filter(t => t.stop.mock.calls.length === 0)
    .length

beforeEach(() => {
  streams = []
  cameraGate = null
  cameraRefused = false
  mockCall = { peopleCount: 0, isJoined: false }
  mockRoom = { id: '!team:localhost', name: 'Team room', isEncrypted: false }
  mockDevices = {}
  mockFetchDevicesFails = false
  mockNoControls = false
  mockJoin.mockReset()
  mockJoin.mockResolvedValue({ ok: true })
  mockSwitchDevice.mockReset()
  mockSwitchDevice.mockResolvedValue(true)
  mockGetUserMedia = jest.fn(async () => {
    if (cameraGate) await cameraGate
    if (cameraRefused) {
      throw new DOMException('Permission denied', 'NotAllowedError')
    }
    const made = fakeStream()
    streams.push(made)
    return made.stream
  })
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: mockGetUserMedia,
      enumerateDevices: () => Promise.resolve([]),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn()
    }
  })
  window.HTMLMediaElement.prototype.play = jest.fn(() => Promise.resolve())
  window.HTMLMediaElement.prototype.pause = jest.fn()
})

async function openDialog({
  isDirect = false
}: { isDirect?: boolean } = {}): Promise<HTMLElement> {
  renderWithTheme(
    withToasts(
      <QueryClientProvider client={new QueryClient()}>
        <CallButton roomId="!team:localhost" isDirect={isDirect} />
      </QueryClientProvider>
    )
  )
  fireEvent.click(screen.getByTestId('start-call'))
  const dialog = await screen.findByTestId('pre-call-dialog')
  // The room name and the pickers: wait for what the screen shows once loaded
  await screen.findByRole('dialog', { name: 'Team room' })
  const loaded = mockFetchDevicesFails
    ? []
    : (
        [
          ['audioinput', 'call.microphoneDevice'],
          ['videoinput', 'call.cameraDevice'],
          ['audiooutput', 'call.speakerDevice']
        ] as const
      ).filter(([kind]) => (mockDevices[kind]?.devices.length ?? 0) > 0)
  await waitFor(() => {
    for (const [kind, name] of loaded) {
      expect(optionLabels(picker(dialog, name))).toEqual(
        mockDevices[kind]?.devices.map(device => device.label)
      )
    }
  })
  return dialog
}

const toggle = (dialog: HTMLElement, name: string): HTMLElement =>
  within(dialog).getByRole('button', { name })
const isPressed = (el: HTMLElement): boolean =>
  el.getAttribute('aria-pressed') === 'true'
const isDisabled = (el: HTMLElement): boolean =>
  (el as HTMLButtonElement).disabled ||
  el.getAttribute('aria-disabled') === 'true'
const picker = (dialog: HTMLElement, name: string): HTMLSelectElement =>
  within(dialog).getByRole('combobox', { name }) as HTMLSelectElement
const optionLabels = (select: HTMLSelectElement): (string | null)[] =>
  within(select)
    .getAllByRole('option')
    .map(option => option.textContent)

async function turnCameraOn(dialog: HTMLElement): Promise<void> {
  fireEvent.click(toggle(dialog, 'call.camera'))
  await waitFor(() => {
    expect(liveTracks()).toBeGreaterThan(0)
  })
}

describe('the screen before a call: what it says', () => {
  it('is titled with the name of the room, not « Before the call »', async () => {
    const dialog = await openDialog()

    expect(
      await screen.findByRole('dialog', { name: 'Team room' })
    ).toBeTruthy()
    expect(dialog.textContent).not.toContain('call.prepare')
  })

  it('nobody in the call: « Start a call », and no line about people', async () => {
    const dialog = await openDialog()

    expect(screen.getByTestId('join-call').textContent).toBe('call.start')
    expect(dialog.textContent).not.toContain('call.ongoing')
  })

  it('people in the call: « Join the call (N) » and who is in it', async () => {
    mockCall = { peopleCount: 2, isJoined: false }
    const dialog = await openDialog()

    expect(screen.getByTestId('join-call').textContent).toBe('call.join(2)')
    expect(dialog.textContent).toContain('call.ongoing(2)')
  })

  it('an encrypted room says its call is end-to-end encrypted', async () => {
    mockRoom = { ...mockRoom, isEncrypted: true }
    const dialog = await openDialog()

    await waitFor(() => {
      expect(dialog.textContent).toContain('call.preCall.encrypted')
    })
  })

  it('a room in the clear says nothing of encryption', async () => {
    const dialog = await openDialog()

    await screen.findByRole('dialog', { name: 'Team room' })
    expect(dialog.textContent).not.toContain('call.preCall.encrypted')
  })
})

describe('the screen before a call: the choice sent to join', () => {
  it('opens with the microphone on and the camera off, and asks the browser for nothing', async () => {
    const dialog = await openDialog()

    expect(isPressed(toggle(dialog, 'call.microphone'))).toBe(true)
    expect(isPressed(toggle(dialog, 'call.camera'))).toBe(false)
    expect(mockGetUserMedia).not.toHaveBeenCalled()
  })

  it('the microphone switch is a flag: turning it off or on opens no stream', async () => {
    const dialog = await openDialog()

    fireEvent.click(toggle(dialog, 'call.microphone'))
    fireEvent.click(toggle(dialog, 'call.microphone'))
    await act(() => Promise.resolve())

    expect(mockGetUserMedia).not.toHaveBeenCalled()
    expect(isPressed(toggle(dialog, 'call.microphone'))).toBe(true)
  })

  it('joins with the microphone on and the camera off when the user changes nothing', async () => {
    await openDialog()

    fireEvent.click(screen.getByTestId('join-call'))

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(mockJoin.mock.calls[0]?.[0]).toBe('!team:localhost')
    expect(mockJoin.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({ withMicrophone: true, withCamera: false })
    )
    expect(mockJoin.mock.calls[0]?.[3]).toBe('pointer')
  })

  it.each([
    ['the microphone', 'call.microphone', false, false],
    ['the camera', 'call.camera', true, true]
  ])(
    'joins as the user switched %s',
    async (_label, name, withMicrophone, withCamera) => {
      const dialog = await openDialog()
      fireEvent.click(toggle(dialog, name))
      await waitFor(() => {
        expect(isPressed(toggle(dialog, name))).toBe(name === 'call.camera')
      })

      fireEvent.click(screen.getByTestId('join-call'))

      await waitFor(() => {
        expect(mockJoin).toHaveBeenCalledTimes(1)
      })
      expect(mockJoin.mock.calls[0]?.[1]).toEqual(
        expect.objectContaining({ withMicrophone, withCamera })
      )
    }
  )

  it('joins with both off when the user turned both off', async () => {
    const dialog = await openDialog()
    fireEvent.click(toggle(dialog, 'call.microphone'))

    fireEvent.click(screen.getByTestId('join-call'))

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(mockJoin.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({ withMicrophone: false, withCamera: false })
    )
  })

  it('joins with both on when the user turned the camera on', async () => {
    const dialog = await openDialog()
    await turnCameraOn(dialog)

    fireEvent.click(screen.getByTestId('join-call'))

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(mockJoin.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({ withMicrophone: true, withCamera: true })
    )
  })

  it('keeps the thread of the call a channel starts (D105)', async () => {
    await openDialog()

    fireEvent.click(screen.getByTestId('join-call'))

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(mockJoin.mock.calls[0]?.[4]).toBe('call.threadRoot')
  })
})

describe('the screen before a call: the camera preview', () => {
  it('shows the camera in a video once the user turns it on', async () => {
    const dialog = await openDialog()
    expect(dialog.querySelector('video')?.srcObject ?? null).toBeNull()

    await turnCameraOn(dialog)

    await waitFor(() => {
      expect(dialog.querySelector('video')?.srcObject).toBe(streams[0]?.stream)
    })
  })

  it('turning the camera off puts its light out', async () => {
    const dialog = await openDialog()
    await turnCameraOn(dialog)

    fireEvent.click(toggle(dialog, 'call.camera'))

    await waitFor(() => {
      expect(liveTracks()).toBe(0)
    })
    expect(isPressed(toggle(dialog, 'call.camera'))).toBe(false)
  })

  it('« Cancel » closes without joining and puts the camera out', async () => {
    const dialog = await openDialog()
    await turnCameraOn(dialog)

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'common.cancel' })
    )

    await waitFor(() => {
      expect(screen.queryByTestId('pre-call-dialog')).toBeNull()
    })
    expect(mockJoin).not.toHaveBeenCalled()
    expect(liveTracks()).toBe(0)
  })

  it('the X closes without joining and puts the camera out', async () => {
    const dialog = await openDialog()
    await turnCameraOn(dialog)

    fireEvent.click(within(dialog).getByTestId('dialog-close'))

    await waitFor(() => {
      expect(screen.queryByTestId('pre-call-dialog')).toBeNull()
    })
    expect(mockJoin).not.toHaveBeenCalled()
    expect(liveTracks()).toBe(0)
  })

  it('Escape closes without joining and puts the camera out', async () => {
    const dialog = await openDialog()
    await turnCameraOn(dialog)

    fireEvent.keyDown(dialog, { key: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByTestId('pre-call-dialog')).toBeNull()
    })
    expect(mockJoin).not.toHaveBeenCalled()
    expect(liveTracks()).toBe(0)
  })

  it('the preview is out before the call is asked to open the camera, and after the screen closed', async () => {
    let liveWhenJoining = -1
    mockJoin.mockImplementation(() => {
      liveWhenJoining = liveTracks()
      return Promise.resolve({ ok: true })
    })
    const dialog = await openDialog()
    await turnCameraOn(dialog)

    fireEvent.click(screen.getByTestId('join-call'))

    await waitFor(() => {
      expect(screen.queryByTestId('pre-call-dialog')).toBeNull()
    })
    expect(liveWhenJoining).toBe(0)
    expect(liveTracks()).toBe(0)
  })

  it('closing before the browser answered leaves no camera on', async () => {
    let open: () => void = () => undefined
    cameraGate = new Promise<void>(resolve => {
      open = resolve
    })
    const dialog = await openDialog()
    fireEvent.click(toggle(dialog, 'call.camera'))
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'common.cancel' })
    )
    await waitFor(() => {
      expect(screen.queryByTestId('pre-call-dialog')).toBeNull()
    })

    await act(async () => {
      open()
      await Promise.resolve()
    })

    await waitFor(() => {
      expect(liveTracks()).toBe(0)
    })
  })

  it('a camera the browser refuses: its switch is disabled and says why, and the call can still be joined', async () => {
    cameraRefused = true
    const dialog = await openDialog()

    fireEvent.click(toggle(dialog, 'call.camera'))

    await waitFor(() => {
      expect(dialog.textContent).toContain('call.preCall.cameraRefused')
    })
    expect(isDisabled(toggle(dialog, 'call.camera'))).toBe(true)
    expect(isPressed(toggle(dialog, 'call.camera'))).toBe(false)
    fireEvent.click(screen.getByTestId('join-call'))
    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(mockJoin.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({ withCamera: false })
    )
  })
})

describe('the screen before a call: a failure to join', () => {
  it('is a toast, the screen stays and the user can try again', async () => {
    mockJoin.mockResolvedValueOnce({ ok: false, error: 'no_permission' })
    const dialog = await openDialog()

    fireEvent.click(screen.getByTestId('join-call'))

    const message = await screen.findByText('error:no_permission')
    expect(dialog.contains(message)).toBe(false)
    expect(within(dialog).queryByRole('alert')).toBeNull()
    expect(screen.getByTestId('pre-call-dialog')).toBeTruthy()
    await waitFor(() => {
      expect(isDisabled(screen.getByTestId('join-call'))).toBe(false)
    })
    fireEvent.click(screen.getByTestId('join-call'))
    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(2)
    })
  })

  it('a failed join does not apply the devices picked', async () => {
    mockDevices = {
      audioinput: {
        devices: [
          { id: 'mic1', label: 'Built-in microphone' },
          { id: 'mic2', label: 'USB microphone' }
        ],
        activeId: 'mic1'
      }
    }
    mockJoin.mockResolvedValueOnce({ ok: false, error: 'no_permission' })
    const dialog = await openDialog()
    fireEvent.change(picker(dialog, 'call.microphoneDevice'), {
      target: { value: 'mic2' }
    })

    fireEvent.click(screen.getByTestId('join-call'))

    await screen.findByText('error:no_permission')
    expect(mockSwitchDevice).not.toHaveBeenCalled()
  })

  it('is an error toast: it stays until closed', async () => {
    mockJoin.mockResolvedValueOnce({ ok: false, error: 'no_permission' })
    await openDialog()

    fireEvent.click(screen.getByTestId('join-call'))

    await screen.findByText('error:no_permission')
    expect(screen.getByTestId('toast-close')).toBeTruthy()
    fireEvent.click(document.body)
    await act(() => Promise.resolve())
    expect(screen.queryByText('error:no_permission')).not.toBeNull()
  })

  it('without call controls, « Join » does nothing visible: the screen stays, no toast', async () => {
    mockNoControls = true
    const dialog = await openDialog()

    fireEvent.click(screen.getByTestId('join-call'))

    await act(() => Promise.resolve())
    await waitFor(() => {
      expect(isDisabled(screen.getByTestId('join-call'))).toBe(false)
    })
    expect(mockJoin).not.toHaveBeenCalled()
    expect(screen.getByTestId('pre-call-dialog')).toBe(dialog)
    expect(screen.queryByTestId('toast-close')).toBeNull()
    expect(screen.queryByText(/^error:/)).toBeNull()
  })

  it('while joining, « Join » cannot be pressed twice', async () => {
    let finish: (value: { ok: true }) => void = () => undefined
    mockJoin.mockReturnValue(
      new Promise(resolve => {
        finish = resolve
      })
    )
    await openDialog()

    fireEvent.click(screen.getByTestId('join-call'))
    await waitFor(() => {
      expect(isDisabled(screen.getByTestId('join-call'))).toBe(true)
    })
    fireEvent.click(screen.getByTestId('join-call'))

    expect(mockJoin).toHaveBeenCalledTimes(1)
    await act(async () => {
      finish({ ok: true })
      await Promise.resolve()
    })
  })
})

describe('the screen before a call: the devices', () => {
  beforeEach(() => {
    mockDevices = {
      audioinput: {
        devices: [
          { id: 'mic1', label: 'Built-in microphone' },
          { id: 'mic2', label: 'USB microphone' }
        ],
        activeId: 'mic1'
      },
      videoinput: {
        devices: [
          { id: 'cam1', label: 'FaceTime camera' },
          { id: 'cam2', label: 'External camera' }
        ],
        activeId: 'cam1'
      },
      audiooutput: {
        devices: [
          { id: 'spk1', label: 'Laptop speakers' },
          { id: 'spk2', label: 'Headphones' }
        ],
        activeId: 'spk1'
      }
    }
  })

  it('lists the microphones, cameras and speakers, the one in use selected', async () => {
    const dialog = await openDialog()

    const mic = picker(dialog, 'call.microphoneDevice')
    const cam = picker(dialog, 'call.cameraDevice')
    const speaker = picker(dialog, 'call.speakerDevice')
    expect(optionLabels(mic)).toEqual(['Built-in microphone', 'USB microphone'])
    expect(optionLabels(cam)).toEqual(['FaceTime camera', 'External camera'])
    expect(optionLabels(speaker)).toEqual(['Laptop speakers', 'Headphones'])
    expect([mic.value, cam.value, speaker.value]).toEqual([
      'mic1',
      'cam1',
      'spk1'
    ])
  })

  it('a browser that cannot choose its speaker offers no speaker picker', async () => {
    mockDevices = {
      ...mockDevices,
      audiooutput: { devices: [], activeId: null }
    }
    const dialog = await openDialog()

    expect(
      within(dialog).queryByRole('combobox', { name: 'call.speakerDevice' })
    ).toBeNull()
    expect(picker(dialog, 'call.microphoneDevice')).toBeTruthy()
  })

  it('devices that cannot be listed leave the call joinable', async () => {
    mockFetchDevicesFails = true
    await openDialog()

    fireEvent.click(screen.getByTestId('join-call'))

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
  })

  it('the devices picked reach the call once it is joined, and only those', async () => {
    const dialog = await openDialog()
    fireEvent.change(picker(dialog, 'call.microphoneDevice'), {
      target: { value: 'mic2' }
    })
    fireEvent.change(picker(dialog, 'call.speakerDevice'), {
      target: { value: 'spk2' }
    })
    const joinedBefore = { done: false }
    mockJoin.mockImplementation(() => {
      joinedBefore.done = true
      return Promise.resolve({ ok: true })
    })
    mockSwitchDevice.mockImplementation(() => {
      expect(joinedBefore.done).toBe(true)
      return Promise.resolve(true)
    })

    fireEvent.click(screen.getByTestId('join-call'))

    await waitFor(() => {
      expect(mockSwitchDevice).toHaveBeenCalledTimes(2)
    })
    expect(mockSwitchDevice).toHaveBeenCalledWith(
      'audioinput',
      'mic2',
      'pointer'
    )
    expect(mockSwitchDevice).toHaveBeenCalledWith(
      'audiooutput',
      'spk2',
      'pointer'
    )
  })

  it('the camera picked reaches the call too', async () => {
    const dialog = await openDialog()
    fireEvent.change(picker(dialog, 'call.cameraDevice'), {
      target: { value: 'cam2' }
    })

    fireEvent.click(screen.getByTestId('join-call'))

    await waitFor(() => {
      expect(mockSwitchDevice).toHaveBeenCalledWith(
        'videoinput',
        'cam2',
        'pointer'
      )
    })
  })

  it('devices left as they were are not switched', async () => {
    await openDialog()

    fireEvent.click(screen.getByTestId('join-call'))

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    await act(() => Promise.resolve())
    expect(mockSwitchDevice).not.toHaveBeenCalled()
  })

  it('picking another camera moves the preview to it and puts the first out', async () => {
    const dialog = await openDialog()
    await turnCameraOn(dialog)
    const first = streams[0]

    fireEvent.change(picker(dialog, 'call.cameraDevice'), {
      target: { value: 'cam2' }
    })

    await waitFor(() => {
      expect(streams.length).toBe(2)
    })
    expect(JSON.stringify(mockGetUserMedia.mock.calls.at(-1))).toContain('cam2')
    expect(first?.tracks.every(track => track.stop.mock.calls.length > 0)).toBe(
      true
    )
    await waitFor(() => {
      expect(dialog.querySelector('video')?.srcObject).toBe(streams[1]?.stream)
    })
  })
})
