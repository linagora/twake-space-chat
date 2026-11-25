/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within
} from '@testing-library/react'

import type { ChatApp } from '@/app/createChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { CallButton } from './CallEntry'

/*
 * Need of 2026-11-16 (Clément, option B, the pre-join of Google Meet), laid
 * out as the pre-join of Meet on 2026-11-21 (Clément, with screenshots): the
 * screen before a call has the room name as its title, who is in the call,
 * that the call is encrypted (D430), a large camera tile with the microphone
 * and camera switches drawn over it (microphone ON and camera ON when it
 * opens: reverses « camera off » of D751), the pickers of microphone, camera
 * and speaker under the tile, no name field, « Start a call » / « Join the
 * call (N) » and « Cancel ». What the switches say is what `join` receives; a
 * device picked reaches the call through `switchDevice` (D570, D573) once the
 * call is joined; the preview never keeps the camera on after the screen
 * closed or the call was joined; an error is a toast.
 *
 * Contract the author must follow (names are free where not listed):
 * - the room name and its encryption come from `app.rooms.fetchRoomList`;
 * - the tile is `precall-preview`: it holds the <video>, the two switches and
 *   stays while the camera is off or refused, saying `call.preCall.cameraOff`;
 *   while the camera opens (switch on, the media has not answered yet) it
 *   stays too, dark, and does not say it (visual audit of 2026-11-22);
 * - the switches are buttons (`aria-pressed`) named `call.microphone` and
 *   `call.camera`, both on when the screen opens; the microphone switch is a
 *   flag, it opens no stream in the screen;
 * - the camera is the one of the media, `controls.media.openCameraPreview(
 *   deviceId)`: the screen never calls `getUserMedia` itself; its handle is
 *   attached to the <video> of the tile and closed when the camera goes out;
 *   null (or no call controls) is a refused camera;
 * - `join` gets the switches as `withMicrophone` / `withCamera`, not
 *   `joinChoice()`; CallView does not ask for the microphone again
 *   (CallView.micChoice.spec.tsx);
 * - the pickers are native selects named `call.microphoneDevice`,
 *   `call.cameraDevice` and `call.speakerDevice`, filled by
 *   `controls.media.fetchDevices(kind)`; no speaker picker without a speaker;
 * - the encryption line is the key `call.preCall.encrypted`, the refused
 *   camera the key `call.preCall.cameraRefused`; « Cancel » is `common.cancel`.
 * The background button of the tile is in CallEntry.background.spec.tsx.
 *
 * Need of 2026-11-22 (product owner): the camera switch opens as the previous
 * meeting left it, kept by the browser (last describe of this file). Contract:
 * `preCallCameraChoice.ts`, localStorage key `twake-chat:pre-call-camera`,
 * `"on"` / `"off"`, written at Join only; what is kept is the switch, never a
 * refusal of the browser.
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
jest.mock('../chatAppContext', () => {
  // One app for the whole file, as the real one is stable: a new object at
  // each render would look like another app to the screen
  const make = (): unknown => ({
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
                openCameraPreview: mockOpenCameraPreview,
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
  const made = new Map<boolean, unknown>()
  return {
    useChatApp: () => {
      if (!made.has(mockNoControls)) made.set(mockNoControls, make())
      return made.get(mockNoControls)
    }
  }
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

// The media: a camera that lights up while a preview is not closed
interface FakePreview {
  deviceId: string | undefined
  attach: jest.Mock<() => void, [HTMLMediaElement]>
  detach: jest.Mock
  close: jest.Mock
}
type PreviewHandle = Pick<FakePreview, 'attach' | 'close'>
let previews: FakePreview[] = []
const mockOpenCameraPreview = jest.fn<
  Promise<PreviewHandle | null>,
  [string | undefined]
>()
// The screen must not open the camera itself any more
let mockGetUserMedia: jest.Mock
let cameraGate: Promise<void> | null = null
let cameraRefused = false

const livePreviews = (): FakePreview[] =>
  previews.filter(preview => preview.close.mock.calls.length === 0)
const liveTracks = (): number => livePreviews().length

beforeEach(() => {
  // The camera choice of one test must not open the screen of the next
  localStorage.clear()
  previews = []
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
  mockOpenCameraPreview.mockReset()
  mockOpenCameraPreview.mockImplementation(async deviceId => {
    if (cameraGate) await cameraGate
    if (cameraRefused) return null
    const detach = jest.fn()
    const preview: FakePreview = {
      deviceId,
      attach: jest.fn<() => void, [HTMLMediaElement]>(() => detach),
      detach,
      close: jest.fn()
    }
    previews.push(preview)
    return { attach: preview.attach, close: preview.close }
  })
  mockGetUserMedia = jest.fn(() =>
    Promise.reject(new Error('the screen must ask the media'))
  )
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
  isDirect = false,
  title = 'Team room',
  roomId = '!team:localhost'
}: {
  isDirect?: boolean
  title?: string
  roomId?: string
} = {}): Promise<HTMLElement> {
  renderWithTheme(
    withToasts(
      <QueryClientProvider client={new QueryClient()}>
        <CallButton roomId={roomId} isDirect={isDirect} />
      </QueryClientProvider>
    )
  )
  fireEvent.click(screen.getByTestId('start-call'))
  const dialog = await screen.findByTestId('pre-call-dialog')
  // The room name and the pickers: wait for what the screen shows once loaded
  await screen.findByRole('dialog', { name: title })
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

const tile = (dialog: HTMLElement): HTMLElement =>
  within(dialog).getByTestId('precall-preview')
const video = (dialog: HTMLElement): HTMLVideoElement | null =>
  tile(dialog).querySelector('video')

/** The camera is on when the screen opens: waits for its preview. */
async function cameraIsOn(dialog: HTMLElement): Promise<void> {
  await waitFor(() => {
    expect(liveTracks()).toBe(1)
  })
  expect(isPressed(toggle(dialog, 'call.camera'))).toBe(true)
}

/** Holds the answer of the media for the camera until `open` is called. */
function holdTheCamera(): () => void {
  let open: () => void = () => undefined
  cameraGate = new Promise<void>(resolve => {
    open = resolve
  })
  return open
}

/** The camera was asked for `deviceId` and the media has not answered. */
async function cameraIsOpening(deviceId?: string): Promise<void> {
  await waitFor(() => {
    expect(mockOpenCameraPreview).toHaveBeenLastCalledWith(deviceId)
  })
  // What the screen draws once the request left
  await act(() => Promise.resolve())
  expect(liveTracks()).toBe(0)
}

/** The live preview plays in the video of the tile. */
async function previewPlaysInTheTile(dialog: HTMLElement): Promise<void> {
  await waitFor(() => {
    expect(liveTracks()).toBe(1)
    const element = video(dialog)
    expect(element).not.toBeNull()
    expect(livePreviews()[0]?.attach).toHaveBeenCalledWith(element)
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

  it('a room that is not in the list of the user: titled « Call », the call can still be joined', async () => {
    mockRoom = { ...mockRoom, id: '!elsewhere:localhost' }
    const dialog = await openDialog({ title: 'call.title' })
    await act(() => Promise.resolve())

    expect(screen.getByRole('dialog', { name: 'call.title' })).toBeTruthy()
    expect(dialog.textContent).not.toContain('Team room')
    expect(dialog.textContent).not.toContain('call.preCall.encrypted')
    expect(isDisabled(screen.getByTestId('join-call'))).toBe(false)
  })

  it('a room with an empty name: titled « Call », never an empty title', async () => {
    mockRoom = { ...mockRoom, name: '' }
    await openDialog({ title: 'call.title' })
    await act(() => Promise.resolve())

    expect(screen.getByRole('dialog', { name: 'call.title' })).toBeTruthy()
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
  it('opens with the microphone on and the camera on, the camera asked from the media, never from the browser by the screen', async () => {
    const dialog = await openDialog()

    await cameraIsOn(dialog)
    expect(isPressed(toggle(dialog, 'call.microphone'))).toBe(true)
    expect(mockGetUserMedia).not.toHaveBeenCalled()
  })

  it('the microphone switch is a flag: turning it off or on opens no stream', async () => {
    const dialog = await openDialog()
    await cameraIsOn(dialog)
    const opened = mockOpenCameraPreview.mock.calls.length

    fireEvent.click(toggle(dialog, 'call.microphone'))
    fireEvent.click(toggle(dialog, 'call.microphone'))
    await act(() => Promise.resolve())

    expect(mockGetUserMedia).not.toHaveBeenCalled()
    expect(mockOpenCameraPreview).toHaveBeenCalledTimes(opened)
    expect(isPressed(toggle(dialog, 'call.microphone'))).toBe(true)
  })

  it('joins with the microphone on and the camera on when the user changes nothing', async () => {
    const dialog = await openDialog()
    await cameraIsOn(dialog)

    fireEvent.click(screen.getByTestId('join-call'))

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(mockJoin.mock.calls[0]?.[0]).toBe('!team:localhost')
    expect(mockJoin.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({ withMicrophone: true, withCamera: true })
    )
    expect(mockJoin.mock.calls[0]?.[3]).toBe('pointer')
  })

  it.each([
    ['the microphone', 'call.microphone', false, true],
    ['the camera', 'call.camera', true, false]
  ])(
    'joins as the user switched %s off',
    async (_label, name, withMicrophone, withCamera) => {
      const dialog = await openDialog()
      await cameraIsOn(dialog)
      fireEvent.click(toggle(dialog, name))
      await waitFor(() => {
        expect(isPressed(toggle(dialog, name))).toBe(false)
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
    await cameraIsOn(dialog)
    fireEvent.click(toggle(dialog, 'call.microphone'))
    fireEvent.click(toggle(dialog, 'call.camera'))

    fireEvent.click(screen.getByTestId('join-call'))

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(mockJoin.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({ withMicrophone: false, withCamera: false })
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

describe('the screen before a call: laid out as the pre-join of Meet', () => {
  beforeEach(() => {
    mockDevices = {
      audioinput: {
        devices: [{ id: 'mic1', label: 'Built-in microphone' }],
        activeId: 'mic1'
      },
      videoinput: {
        devices: [{ id: 'cam1', label: 'FaceTime camera' }],
        activeId: 'cam1'
      },
      audiooutput: {
        devices: [{ id: 'spk1', label: 'Laptop speakers' }],
        activeId: 'spk1'
      }
    }
  })

  it('the microphone and camera switches are drawn in the camera tile', async () => {
    const dialog = await openDialog()

    const inTile = within(tile(dialog))
    expect(inTile.getByRole('button', { name: 'call.microphone' })).toBe(
      within(dialog).getByTestId('precall-microphone')
    )
    expect(inTile.getByRole('button', { name: 'call.camera' })).toBe(
      within(dialog).getByTestId('precall-camera')
    )
  })

  it('the three device pickers are under the tile, not in it', async () => {
    const dialog = await openDialog()

    expect(within(tile(dialog)).queryByRole('combobox')).toBeNull()
    for (const [kind, name] of [
      ['audioinput', 'call.microphoneDevice'],
      ['audiooutput', 'call.speakerDevice'],
      ['videoinput', 'call.cameraDevice']
    ] as const) {
      const select = picker(dialog, name)
      expect(
        within(dialog)
          .getByTestId(`call-device-picker-${kind}`)
          .contains(select)
      ).toBe(true)
      expect(
        tile(dialog).compareDocumentPosition(select) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
    }
  })

  it('asks for no name', async () => {
    const dialog = await openDialog()

    expect(within(dialog).queryByRole('textbox')).toBeNull()
  })
})

describe('the screen before a call: the camera preview', () => {
  it('shows the camera in the video of the tile as soon as the screen opens', async () => {
    const dialog = await openDialog()

    await previewPlaysInTheTile(dialog)
    expect(tile(dialog).textContent).not.toContain('call.preCall.cameraOff')
  })

  it('the tile is there before the browser answered for the camera', async () => {
    cameraGate = new Promise<void>(() => undefined)
    const dialog = await openDialog()

    expect(tile(dialog)).toBeTruthy()
    expect(liveTracks()).toBe(0)
  })

  it('while the camera is opening, the tile stays and does not say the camera is off', async () => {
    holdTheCamera()
    const dialog = await openDialog()

    await cameraIsOpening()

    expect(tile(dialog)).toBeTruthy()
    expect(isPressed(toggle(dialog, 'call.camera'))).toBe(true)
    expect(tile(dialog).textContent).not.toContain('call.preCall.cameraOff')
  })

  it('once the camera that was opening answers, it plays in the tile, which never said the camera was off', async () => {
    const open = holdTheCamera()
    const dialog = await openDialog()
    await cameraIsOpening()
    expect(tile(dialog).textContent).not.toContain('call.preCall.cameraOff')

    await act(async () => {
      open()
      await Promise.resolve()
    })

    await previewPlaysInTheTile(dialog)
    expect(tile(dialog).textContent).not.toContain('call.preCall.cameraOff')
    expect(isPressed(toggle(dialog, 'call.camera'))).toBe(true)
  })

  it('turning the camera off puts its light out; the tile stays and says the camera is off', async () => {
    const dialog = await openDialog()
    await cameraIsOn(dialog)

    fireEvent.click(toggle(dialog, 'call.camera'))

    await waitFor(() => {
      expect(liveTracks()).toBe(0)
    })
    expect(isPressed(toggle(dialog, 'call.camera'))).toBe(false)
    expect(tile(dialog).textContent).toContain('call.preCall.cameraOff')
    expect(within(tile(dialog)).getByTestId('precall-camera')).toBeTruthy()
  })

  it('turning the camera back on shows it again', async () => {
    const dialog = await openDialog()
    await cameraIsOn(dialog)
    fireEvent.click(toggle(dialog, 'call.camera'))
    await waitFor(() => {
      expect(liveTracks()).toBe(0)
    })

    fireEvent.click(toggle(dialog, 'call.camera'))

    await previewPlaysInTheTile(dialog)
    expect(previews).toHaveLength(2)
    expect(tile(dialog).textContent).not.toContain('call.preCall.cameraOff')
  })

  it('« Cancel » closes without joining and puts the camera out', async () => {
    const dialog = await openDialog()
    await cameraIsOn(dialog)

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
    await cameraIsOn(dialog)

    fireEvent.click(within(dialog).getByTestId('dialog-close'))

    await waitFor(() => {
      expect(screen.queryByTestId('pre-call-dialog')).toBeNull()
    })
    expect(mockJoin).not.toHaveBeenCalled()
    expect(liveTracks()).toBe(0)
  })

  it('Escape closes without joining and puts the camera out', async () => {
    const dialog = await openDialog()
    await cameraIsOn(dialog)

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
    await cameraIsOn(dialog)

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
    await waitFor(() => {
      expect(mockOpenCameraPreview).toHaveBeenCalled()
    })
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
      expect(previews.length).toBeGreaterThan(0)
      expect(liveTracks()).toBe(0)
    })
  })

  it('closing before the browser refused the camera breaks nothing', async () => {
    const failures: unknown[] = []
    const onFailure = (reason: unknown): void => {
      failures.push(reason)
    }
    process.on('unhandledRejection', onFailure)
    try {
      const answer = holdTheCamera()
      cameraRefused = true
      const dialog = await openDialog()
      await cameraIsOpening()
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'common.cancel' })
      )
      await waitFor(() => {
        expect(screen.queryByTestId('pre-call-dialog')).toBeNull()
      })

      await act(async () => {
        answer()
        await new Promise(resolve => setTimeout(resolve, 20))
      })
    } finally {
      process.off('unhandledRejection', onFailure)
    }

    expect(failures).toEqual([])
    expect(liveTracks()).toBe(0)
    expect(screen.queryByText('call.preCall.cameraRefused')).toBeNull()
  })

  it('a camera the browser refuses: its switch is disabled and says why, the tile stays, and the call can still be joined', async () => {
    cameraRefused = true
    const dialog = await openDialog()

    await waitFor(() => {
      expect(dialog.textContent).toContain('call.preCall.cameraRefused')
    })
    expect(isDisabled(toggle(dialog, 'call.camera'))).toBe(true)
    expect(isPressed(toggle(dialog, 'call.camera'))).toBe(false)
    expect(tile(dialog).textContent).toContain('call.preCall.cameraOff')
    fireEvent.click(screen.getByTestId('join-call'))
    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(mockJoin.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({ withMicrophone: true, withCamera: false })
    )
  })

  it('without call controls there is no camera: the switch is disabled and says why, the tile stays', async () => {
    mockNoControls = true
    const dialog = await openDialog()

    await waitFor(() => {
      expect(dialog.textContent).toContain('call.preCall.cameraRefused')
    })
    expect(isDisabled(toggle(dialog, 'call.camera'))).toBe(true)
    expect(isPressed(toggle(dialog, 'call.camera'))).toBe(false)
    expect(tile(dialog).textContent).toContain('call.preCall.cameraOff')
    expect(mockGetUserMedia).not.toHaveBeenCalled()
    // Nor a background to pick: nothing would keep it
    await act(() => Promise.resolve())
    expect(screen.queryByTestId('precall-background')).toBeNull()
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

  it('the preview is out while joining and comes back when the join failed', async () => {
    let liveWhenJoining = -1
    mockJoin.mockImplementationOnce(() => {
      liveWhenJoining = liveTracks()
      return Promise.resolve({ ok: false, error: 'no_permission' })
    })
    const dialog = await openDialog()
    await cameraIsOn(dialog)

    fireEvent.click(screen.getByTestId('join-call'))

    await screen.findByText('error:no_permission')
    expect(liveWhenJoining).toBe(0)
    await previewPlaysInTheTile(dialog)
    expect(previews.length).toBeGreaterThan(1)
    expect(isPressed(toggle(dialog, 'call.camera'))).toBe(true)
  })

  it('while the call is being joined, the tile no longer plays the camera it gave up', async () => {
    let finish: (value: { ok: true }) => void = () => undefined
    mockJoin.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finish = resolve
        })
    )
    const dialog = await openDialog()
    await previewPlaysInTheTile(dialog)

    fireEvent.click(screen.getByTestId('join-call'))

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(liveTracks()).toBe(0)
    expect(video(dialog)).toBeNull()
    await act(async () => {
      finish({ ok: true })
      await Promise.resolve()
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
    await cameraIsOn(dialog)

    fireEvent.change(picker(dialog, 'call.cameraDevice'), {
      target: { value: 'cam2' }
    })

    await waitFor(() => {
      expect(previews.at(-1)?.deviceId).toBe('cam2')
    })
    expect(livePreviews()).toEqual([previews.at(-1)])
    await previewPlaysInTheTile(dialog)
    expect(mockGetUserMedia).not.toHaveBeenCalled()
  })

  it('while the camera picked is opening, the tile does not say the camera is off', async () => {
    const dialog = await openDialog()
    await cameraIsOn(dialog)
    const open = holdTheCamera()

    fireEvent.change(picker(dialog, 'call.cameraDevice'), {
      target: { value: 'cam2' }
    })
    await cameraIsOpening('cam2')

    expect(isPressed(toggle(dialog, 'call.camera'))).toBe(true)
    expect(tile(dialog).textContent).not.toContain('call.preCall.cameraOff')
    await act(async () => {
      open()
      await Promise.resolve()
    })
    await previewPlaysInTheTile(dialog)
    expect(livePreviews()[0]?.deviceId).toBe('cam2')
    expect(tile(dialog).textContent).not.toContain('call.preCall.cameraOff')
  })

  it('picking another camera while the camera is off lights nothing up', async () => {
    const dialog = await openDialog()
    await cameraIsOn(dialog)
    fireEvent.click(toggle(dialog, 'call.camera'))
    await waitFor(() => {
      expect(liveTracks()).toBe(0)
    })
    const opened = mockOpenCameraPreview.mock.calls.length

    fireEvent.change(picker(dialog, 'call.cameraDevice'), {
      target: { value: 'cam2' }
    })
    await act(() => Promise.resolve())

    expect(mockOpenCameraPreview).toHaveBeenCalledTimes(opened)
    expect(liveTracks()).toBe(0)
  })
})

describe('the screen before a call: the camera as the previous meeting left it', () => {
  const CAMERA_CHOICE = 'twake-chat:pre-call-camera'
  const storageSpies: jest.SpyInstance[] = []

  beforeEach(() => {
    // A camera to list: once its picker is filled, the screen had the time to
    // ask for the camera if it wanted it
    mockDevices = {
      videoinput: {
        devices: [{ id: 'cam1', label: 'FaceTime camera' }],
        activeId: 'cam1'
      }
    }
  })
  afterEach(() => {
    // `resetMocks` empties a spy, it does not give the storage back
    for (const spy of storageSpies.splice(0)) spy.mockRestore()
  })

  /** A private window: the storage refuses every read and every write. */
  function storageIsRefused(): void {
    const refuse = (): never => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    }
    storageSpies.push(
      jest.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse),
      jest.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse)
    )
  }

  /** Joins the call from the open screen, which closes. */
  async function joinTheCall(): Promise<void> {
    const joined = mockJoin.mock.calls.length
    fireEvent.click(screen.getByTestId('join-call'))
    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(joined + 1)
      expect(screen.queryByTestId('pre-call-dialog')).toBeNull()
    })
  }

  /** The screen of a later meeting: the page is new, only the browser kept. */
  async function openTheNextTime(
    options: Parameters<typeof openDialog>[0] = {}
  ): Promise<HTMLElement> {
    cleanup()
    previews = []
    mockOpenCameraPreview.mockClear()
    return openDialog(options)
  }

  /** The screen opened with the camera off by choice: nothing asked. */
  async function cameraIsOffByChoice(dialog: HTMLElement): Promise<void> {
    await act(() => Promise.resolve())
    expect(mockOpenCameraPreview).not.toHaveBeenCalled()
    expect(liveTracks()).toBe(0)
    expect(isPressed(toggle(dialog, 'call.camera'))).toBe(false)
    expect(tile(dialog).textContent).toContain('call.preCall.cameraOff')
    // Off, not refused: the switch can still turn it on
    expect(isDisabled(toggle(dialog, 'call.camera'))).toBe(false)
    expect(dialog.textContent).not.toContain('call.preCall.cameraRefused')
  }

  const closers: [string, (dialog: HTMLElement) => void][] = [
    [
      '« Cancel »',
      dialog => {
        fireEvent.click(
          within(dialog).getByRole('button', { name: 'common.cancel' })
        )
      }
    ],
    [
      'the X',
      dialog => {
        fireEvent.click(within(dialog).getByTestId('dialog-close'))
      }
    ],
    [
      'Escape',
      dialog => {
        fireEvent.keyDown(dialog, { key: 'Escape' })
      }
    ]
  ]
  async function closeWith(
    dialog: HTMLElement,
    close: (dialog: HTMLElement) => void
  ): Promise<void> {
    close(dialog)
    await waitFor(() => {
      expect(screen.queryByTestId('pre-call-dialog')).toBeNull()
    })
    expect(mockJoin).not.toHaveBeenCalled()
  }

  it('camera switched off, then the call joined: the next screen opens with the camera off, nothing asked from the media', async () => {
    const dialog = await openDialog()
    await cameraIsOn(dialog)
    fireEvent.click(toggle(dialog, 'call.camera'))
    await joinTheCall()

    const next = await openTheNextTime()

    await cameraIsOffByChoice(next)
    // Only the camera is remembered: the microphone opens on as before
    expect(isPressed(toggle(next, 'call.microphone'))).toBe(true)
    expect(mockGetUserMedia).not.toHaveBeenCalled()
  })

  it('the camera left off by the previous meeting is off in any room', async () => {
    const dialog = await openDialog()
    await cameraIsOn(dialog)
    fireEvent.click(toggle(dialog, 'call.camera'))
    await joinTheCall()

    const next = await openTheNextTime({
      roomId: '!other:localhost',
      title: 'call.title'
    })

    await cameraIsOffByChoice(next)
  })

  it('a camera kept off by the browser: the screen opens off and the call is joined without the camera', async () => {
    localStorage.setItem(CAMERA_CHOICE, 'off')
    const dialog = await openDialog()
    await cameraIsOffByChoice(dialog)

    await joinTheCall()

    expect(mockJoin.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({ withMicrophone: true, withCamera: false })
    )
  })

  it('a camera kept on by the browser: the screen opens with the camera on', async () => {
    localStorage.setItem(CAMERA_CHOICE, 'on')

    const dialog = await openDialog()

    await cameraIsOn(dialog)
  })

  it('a camera kept off can be switched on from the screen: it shows in the tile', async () => {
    localStorage.setItem(CAMERA_CHOICE, 'off')
    const dialog = await openDialog()
    await cameraIsOffByChoice(dialog)

    fireEvent.click(toggle(dialog, 'call.camera'))

    await previewPlaysInTheTile(dialog)
    expect(tile(dialog).textContent).not.toContain('call.preCall.cameraOff')
  })

  it('camera kept off, switched on, then the call joined: the next screen opens with the camera on', async () => {
    localStorage.setItem(CAMERA_CHOICE, 'off')
    const dialog = await openDialog()
    await cameraIsOffByChoice(dialog)
    fireEvent.click(toggle(dialog, 'call.camera'))
    await cameraIsOn(dialog)
    await joinTheCall()

    const next = await openTheNextTime()

    await cameraIsOn(next)
  })

  it.each(closers)(
    'camera switched off, then %s: nothing is kept, the next screen opens with the camera on',
    async (_label, close) => {
      const dialog = await openDialog()
      await cameraIsOn(dialog)
      fireEvent.click(toggle(dialog, 'call.camera'))
      await waitFor(() => {
        expect(isPressed(toggle(dialog, 'call.camera'))).toBe(false)
      })
      await closeWith(dialog, close)

      const next = await openTheNextTime()

      await cameraIsOn(next)
    }
  )

  it.each(closers)(
    'camera kept off, switched on, then %s: the next screen still opens with the camera off',
    async (_label, close) => {
      localStorage.setItem(CAMERA_CHOICE, 'off')
      const dialog = await openDialog()
      await cameraIsOffByChoice(dialog)
      fireEvent.click(toggle(dialog, 'call.camera'))
      await cameraIsOn(dialog)
      await closeWith(dialog, close)

      const next = await openTheNextTime()

      await cameraIsOffByChoice(next)
    }
  )

  it('a camera wanted and refused by the browser, then the call joined: the next screen asks for the camera again', async () => {
    cameraRefused = true
    const dialog = await openDialog()
    await waitFor(() => {
      expect(dialog.textContent).toContain('call.preCall.cameraRefused')
    })
    await joinTheCall()
    expect(mockJoin.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({ withCamera: false })
    )

    cameraRefused = false
    const next = await openTheNextTime()

    await cameraIsOn(next)
    expect(mockOpenCameraPreview).toHaveBeenCalled()
  })

  it('a camera kept on, refused this time, then the call joined: the next screen still asks for it', async () => {
    localStorage.setItem(CAMERA_CHOICE, 'on')
    cameraRefused = true
    const dialog = await openDialog()
    await waitFor(() => {
      expect(dialog.textContent).toContain('call.preCall.cameraRefused')
    })
    await joinTheCall()

    cameraRefused = false
    const next = await openTheNextTime()

    await cameraIsOn(next)
  })

  it('a browser that refuses its storage (private window): the screen opens with the camera on and the call is still joined', async () => {
    storageIsRefused()
    expect(() => localStorage.getItem('any')).toThrow()
    const dialog = await openDialog()
    await cameraIsOn(dialog)
    fireEvent.click(toggle(dialog, 'call.camera'))

    await joinTheCall()

    expect(mockJoin.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({ withMicrophone: true, withCamera: false })
    )
    expect(screen.queryByText(/^error:/)).toBeNull()
  })

  it.each([['garbage'], ['false'], ['0'], [''], ['OFF'], ['{"isOn":false}']])(
    'a kept value that means nothing (%p) reads as nothing kept: the camera is on',
    async stored => {
      localStorage.setItem(CAMERA_CHOICE, stored)

      const dialog = await openDialog()

      await cameraIsOn(dialog)
    }
  )
})
