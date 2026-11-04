/** @jest-environment jsdom */
import { DEFAULT_CALL_CHOICE } from '@/domain/call'

import { LiveKitCallMedia } from './LiveKitCallMedia'

const mockGetLocalDevices = jest.fn<Promise<MediaDeviceInfo[]>, [string]>()
const mockGetActiveDevice = jest.fn<string | undefined, [string]>()
const mockSwitchActiveDevice = jest.fn<Promise<boolean>, [string, string]>()
const mockSetMicrophoneEnabled = jest.fn<Promise<void>, [boolean]>()
const mockSetCameraEnabled = jest.fn<Promise<void>, [boolean]>()
let mockCanChooseOutput = false

// livekit-client does not load in jsdom (no TextEncoder): what the adapter
// asks of it stands in
jest.mock('./e2eeWorker', () => ({ newE2eeWorker: jest.fn() }))
jest.mock('livekit-client', () => ({
  BaseKeyProvider: Object,
  RoomEvent: {},
  Track: { Kind: {}, Source: {} },
  supportsAudioOutputSelection: () => mockCanChooseOutput,
  Room: class {
    static getLocalDevices(kind: string): Promise<MediaDeviceInfo[]> {
      return mockGetLocalDevices(kind)
    }
    getActiveDevice = mockGetActiveDevice
    switchActiveDevice = mockSwitchActiveDevice
    localParticipant = {
      setMicrophoneEnabled: mockSetMicrophoneEnabled,
      setCameraEnabled: mockSetCameraEnabled
    }
    on = (): void => undefined
    connect = (): Promise<void> => Promise.resolve()
    disconnect = (): Promise<void> => Promise.resolve()
  }
}))

const server = { url: 'wss://livekit.test', token: 'token', isEncrypted: false }
const noMedia = {
  ...DEFAULT_CALL_CHOICE,
  withMicrophone: false,
  withCamera: false
}
const info = (deviceId: string, label: string): MediaDeviceInfo =>
  ({ deviceId, label }) as MediaDeviceInfo

const inCall = async (): Promise<LiveKitCallMedia> => {
  const media = new LiveKitCallMedia()
  await media.connect(server, noMedia)
  return media
}

describe('the devices of a call', () => {
  beforeEach(() => {
    jest.resetAllMocks()
    mockCanChooseOutput = false
  })

  test('lists the devices of a kind, a device without id is none', async () => {
    mockGetLocalDevices.mockResolvedValue([
      info('', ''),
      info('usb', 'USB'),
      info('mac', 'Mac')
    ])

    expect(await new LiveKitCallMedia().fetchDevices('audioinput')).toEqual({
      devices: [
        { id: 'usb', label: 'USB' },
        { id: 'mac', label: 'Mac' }
      ],
      activeId: 'usb'
    })
  })

  test('marks the device the call uses', async () => {
    mockGetLocalDevices.mockResolvedValue([
      info('usb', 'USB'),
      info('mac', 'Mac')
    ])
    mockGetActiveDevice.mockReturnValue('mac')
    const media = await inCall()

    expect((await media.fetchDevices('videoinput')).activeId).toBe('mac')
  })

  test('a browser that refuses the permission: no device, no failure', async () => {
    mockGetLocalDevices.mockRejectedValue(
      new DOMException('Denied', 'NotAllowedError')
    )

    expect(await new LiveKitCallMedia().fetchDevices('videoinput')).toEqual({
      devices: [],
      activeId: null
    })
  })

  test('a browser that cannot choose its output offers none', async () => {
    expect(await new LiveKitCallMedia().fetchDevices('audiooutput')).toEqual({
      devices: [],
      activeId: null
    })
    expect(mockGetLocalDevices).not.toHaveBeenCalled()
  })

  test('a browser that can lists its outputs', async () => {
    mockCanChooseOutput = true
    mockGetLocalDevices.mockResolvedValue([info('default', 'Speakers')])

    expect(
      (await new LiveKitCallMedia().fetchDevices('audiooutput')).devices
    ).toEqual([{ id: 'default', label: 'Speakers' }])
  })

  test('switches the device of the room at once', async () => {
    mockSwitchActiveDevice.mockResolvedValue(true)
    const media = await inCall()

    expect(await media.switchDevice('audiooutput', 'usb')).toBe(true)

    expect(mockSwitchActiveDevice).toHaveBeenCalledWith('audiooutput', 'usb')
  })

  test('the answer of LiveKit, which compares ids, is no failure', async () => {
    mockSwitchActiveDevice.mockResolvedValue(false)
    const media = await inCall()

    expect(await media.switchDevice('audioinput', 'default')).toBe(true)
  })

  test('a device the browser could not open is a failure', async () => {
    mockSwitchActiveDevice.mockRejectedValue(new Error('NotReadableError'))
    const media = await inCall()

    expect(await media.switchDevice('audioinput', 'usb')).toBe(false)
  })

  describe('a device the browser could not open: LiveKit has stopped the track', () => {
    const refuseDevice = (device: string, ...others: string[]): void => {
      mockSwitchActiveDevice.mockImplementation((_kind, id) =>
        id === device || others.includes(id)
          ? Promise.reject(new Error('NotReadableError'))
          : Promise.resolve(true)
      )
    }

    test('goes back to the device it was using, and says it failed', async () => {
      mockGetActiveDevice.mockReturnValue('mac')
      refuseDevice('usb')
      const media = await inCall()

      expect(await media.switchDevice('audioinput', 'usb')).toBe(false)

      expect(mockSwitchActiveDevice).toHaveBeenLastCalledWith(
        'audioinput',
        'mac'
      )
      expect(mockSetMicrophoneEnabled).not.toHaveBeenCalled()
    })

    test('that one gone too: the microphone shows off, as it is', async () => {
      mockGetActiveDevice.mockReturnValue('mac')
      refuseDevice('usb', 'mac')
      const media = await inCall()

      expect(await media.switchDevice('audioinput', 'usb')).toBe(false)

      expect(mockSetMicrophoneEnabled).toHaveBeenCalledWith(false)
      expect(mockSetCameraEnabled).not.toHaveBeenCalled()
    })

    test('no device known before: the camera shows off', async () => {
      refuseDevice('usb')
      const media = await inCall()

      expect(await media.switchDevice('videoinput', 'usb')).toBe(false)

      expect(mockSwitchActiveDevice).toHaveBeenCalledTimes(1)
      expect(mockSetCameraEnabled).toHaveBeenCalledWith(false)
      expect(mockSetMicrophoneEnabled).not.toHaveBeenCalled()
    })

    test('an output stops no track: nothing to put back', async () => {
      mockGetActiveDevice.mockReturnValue('default')
      refuseDevice('hp')
      const media = await inCall()

      expect(await media.switchDevice('audiooutput', 'hp')).toBe(false)

      expect(mockSwitchActiveDevice).toHaveBeenCalledTimes(1)
      expect(mockSetMicrophoneEnabled).not.toHaveBeenCalled()
      expect(mockSetCameraEnabled).not.toHaveBeenCalled()
    })
  })

  test('outside a call, nothing to switch', async () => {
    expect(await new LiveKitCallMedia().switchDevice('audioinput', 'usb')).toBe(
      false
    )
  })
})
