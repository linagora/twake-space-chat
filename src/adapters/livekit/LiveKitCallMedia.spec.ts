/** @jest-environment jsdom */
import { DEFAULT_CALL_CHOICE } from '@/domain/call'
import { STORAGE_KEYS } from '@/domain/extensions'

import { LiveKitCallMedia } from './LiveKitCallMedia'
import { newE2eeWorker } from './e2eeWorker'

const mockNewRoom = jest.fn<unknown, [unknown]>()
const mockGetLocalDevices = jest.fn<
  Promise<MediaDeviceInfo[]>,
  [string, boolean?]
>()
const mockGetActiveDevice = jest.fn<string | undefined, [string]>()
const mockSwitchActiveDevice = jest.fn<Promise<boolean>, [string, string]>()
const mockSetMicrophoneEnabled = jest.fn<Promise<void>, [boolean]>()
const mockSetCameraEnabled = jest.fn<Promise<void>, [boolean]>()
const mockRoomConnect = jest.fn<Promise<void>, []>()
const mockRoomDisconnect = jest.fn<Promise<void>, []>()
const mockTextStreamHandlers = new Map<
  string,
  (reader: unknown, sender: { identity: string }) => void
>()
const mockHandlers = new Map<unknown, ((...args: unknown[]) => void)[]>()
const mockEmit = (event: string, ...args: unknown[]): void => {
  mockHandlers.get(event)?.forEach(handler => {
    handler(...args)
  })
}
let mockCanChooseOutput = false
let mockCanPlaybackAudio = true
const mockStartAudio = jest.fn<Promise<void>, []>()

// livekit-client does not load in jsdom (no TextEncoder): what the adapter
// asks of it stands in
jest.mock('./e2eeWorker', () => ({ newE2eeWorker: jest.fn() }))
jest.mock('livekit-client', () => ({
  BaseKeyProvider: Object,
  RoomEvent: { Disconnected: 'disconnected' },
  // As LiveKit: a numeric enum, so a value gives back its name
  DisconnectReason: {
    UNKNOWN_REASON: 0,
    0: 'UNKNOWN_REASON',
    CLIENT_INITIATED: 1,
    1: 'CLIENT_INITIATED',
    DUPLICATE_IDENTITY: 2,
    2: 'DUPLICATE_IDENTITY',
    PARTICIPANT_REMOVED: 4,
    4: 'PARTICIPANT_REMOVED',
    ROOM_DELETED: 5,
    5: 'ROOM_DELETED'
  },
  Track: { Kind: {}, Source: {} },
  supportsAudioOutputSelection: () => mockCanChooseOutput,
  Room: class {
    constructor(options: unknown) {
      mockNewRoom(options)
    }
    static getLocalDevices(
      kind: string,
      requestPermissions?: boolean
    ): Promise<MediaDeviceInfo[]> {
      return mockGetLocalDevices(kind, requestPermissions)
    }
    get canPlaybackAudio(): boolean {
      return mockCanPlaybackAudio
    }
    startAudio = mockStartAudio
    getActiveDevice = mockGetActiveDevice
    switchActiveDevice = mockSwitchActiveDevice
    localParticipant = {
      setMicrophoneEnabled: mockSetMicrophoneEnabled,
      setCameraEnabled: mockSetCameraEnabled
    }
    on = (event: unknown, handler: (...args: unknown[]) => void): void => {
      mockHandlers.set(event, [...(mockHandlers.get(event) ?? []), handler])
    }
    registerTextStreamHandler = (
      topic: string,
      handler: (reader: unknown, sender: { identity: string }) => void
    ): void => {
      mockTextStreamHandlers.set(topic, handler)
    }
    setE2EEEnabled = (): Promise<void> => Promise.resolve()
    connect = mockRoomConnect
    disconnect = mockRoomDisconnect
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
    localStorage.clear()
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

describe('joining a call', () => {
  beforeEach(() => {
    jest.resetAllMocks()
    localStorage.clear()
  })

  test('opens only the inputs the user chose', async () => {
    expect(
      await new LiveKitCallMedia().connect(server, {
        withMicrophone: true,
        withCamera: false
      })
    ).toEqual({ ok: true })
    expect(mockSetMicrophoneEnabled).toHaveBeenCalledWith(true)
    expect(mockSetCameraEnabled).not.toHaveBeenCalled()

    await new LiveKitCallMedia().connect(server, {
      withMicrophone: false,
      withCamera: true
    })

    expect(mockSetCameraEnabled).toHaveBeenCalledWith(true)
    expect(mockSetMicrophoneEnabled).toHaveBeenCalledTimes(1)
  })

  test('a server it cannot reach is a connection failure', async () => {
    mockRoomConnect.mockRejectedValue(new Error('offline'))

    expect(await new LiveKitCallMedia().connect(server, noMedia)).toEqual({
      ok: false,
      error: 'connection_failed'
    })
  })

  test('an input refused leaves the call, as a media failure', async () => {
    mockSetMicrophoneEnabled.mockRejectedValue(new Error('NotAllowedError'))

    expect(
      await new LiveKitCallMedia().connect(server, {
        withMicrophone: true,
        withCamera: false
      })
    ).toEqual({ ok: false, error: 'media_failed' })
    expect(mockRoomDisconnect).toHaveBeenCalled()
  })
})

describe('the devices of the next call', () => {
  /** What the room of the next call is told to use. */
  const nextCallOptions = async (): Promise<unknown> => {
    await inCall()
    return mockNewRoom.mock.lastCall?.[0]
  }

  beforeEach(() => {
    jest.resetAllMocks()
    localStorage.clear()
    mockGetLocalDevices.mockResolvedValue([
      info('usb', 'USB'),
      info('webcam', 'Webcam'),
      info('headset', 'Headset')
    ])
  })

  test('nothing picked: the defaults of the browser', async () => {
    expect(await nextCallOptions()).toMatchObject({
      audioCaptureDefaults: {},
      videoCaptureDefaults: {},
      audioOutput: {}
    })
  })

  test('starts on the devices picked in an earlier call', async () => {
    const media = await inCall()
    await media.switchDevice('audioinput', 'usb')
    await media.switchDevice('videoinput', 'webcam')
    await media.switchDevice('audiooutput', 'headset')

    expect(await nextCallOptions()).toMatchObject({
      audioCaptureDefaults: { deviceId: { exact: 'usb' } },
      videoCaptureDefaults: { deviceId: { exact: 'webcam' } },
      audioOutput: { deviceId: 'headset' }
    })
  })

  test('never asks for a permission to read the devices', async () => {
    const media = await inCall()
    await media.switchDevice('videoinput', 'webcam')
    await inCall()

    expect(mockGetLocalDevices).toHaveBeenCalled()
    for (const [, requestPermissions] of mockGetLocalDevices.mock.calls) {
      expect(requestPermissions).toBe(false)
    }
  })

  test('a device unplugged since: the default one, the call goes on', async () => {
    const media = await inCall()
    await media.switchDevice('audioinput', 'usb')
    await media.switchDevice('audiooutput', 'headset')
    mockGetLocalDevices.mockResolvedValue([info('mac', 'Mac')])

    const options = (await nextCallOptions()) as {
      audioCaptureDefaults: object
      audioOutput: object
    }

    expect(options.audioCaptureDefaults).toEqual({})
    expect(options.audioOutput).toEqual({})
  })

  test('a browser that changed the ids: found by its name', async () => {
    const media = await inCall()
    await media.switchDevice('audioinput', 'usb')
    mockGetLocalDevices.mockResolvedValue([
      info('other', 'Mac'),
      info('new-id', 'USB')
    ])

    expect(await nextCallOptions()).toMatchObject({
      audioCaptureDefaults: { deviceId: { exact: 'new-id' } }
    })
  })

  test('a device without a name never matches another by its name', async () => {
    mockGetLocalDevices.mockResolvedValue([info('usb', '')])
    const media = await inCall()
    await media.switchDevice('audioinput', 'usb')
    mockGetLocalDevices.mockResolvedValue([info('hidden', '')])

    await inCall()

    expect(mockNewRoom.mock.lastCall?.[0]).toMatchObject({
      audioCaptureDefaults: {}
    })
    expect(
      (mockNewRoom.mock.lastCall?.[0] as { audioCaptureDefaults: object })
        .audioCaptureDefaults
    ).toEqual({})
  })

  test('something else under the key: the defaults', async () => {
    localStorage.setItem(`${STORAGE_KEYS.callDevice}audioinput`, 'not json')

    expect(
      ((await nextCallOptions()) as { audioCaptureDefaults: object })
        .audioCaptureDefaults
    ).toEqual({})
  })

  test('devices the browser will not list: the default ones', async () => {
    const media = await inCall()
    await media.switchDevice('audioinput', 'usb')
    mockGetLocalDevices.mockRejectedValue(new Error('NotAllowedError'))

    expect(await nextCallOptions()).toMatchObject({ audioCaptureDefaults: {} })
    expect(
      (mockNewRoom.mock.lastCall?.[0] as { audioCaptureDefaults: object })
        .audioCaptureDefaults
    ).toEqual({})
  })

  test('a pick the list does not show yet is kept by its id', async () => {
    const media = await inCall()
    await media.switchDevice('audioinput', 'just-plugged')
    mockGetLocalDevices.mockResolvedValue([info('just-plugged', 'New')])

    expect(await nextCallOptions()).toMatchObject({
      audioCaptureDefaults: { deviceId: { exact: 'just-plugged' } }
    })
  })

  test('the last pick wins, a refused one is not kept', async () => {
    const media = await inCall()
    await media.switchDevice('audioinput', 'usb')
    mockSwitchActiveDevice.mockRejectedValueOnce(new Error('NotFoundError'))
    await media.switchDevice('audioinput', 'broken')

    expect(await nextCallOptions()).toMatchObject({
      audioCaptureDefaults: { deviceId: { exact: 'usb' } }
    })
  })

  test('a browser without storage still switches and joins', async () => {
    const refuse = (): never => {
      throw new DOMException('Blocked', 'SecurityError')
    }
    const read = jest
      .spyOn(Storage.prototype, 'getItem')
      .mockImplementation(refuse)
    const write = jest
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(refuse)
    try {
      const media = await inCall()

      expect(await media.switchDevice('audioinput', 'usb')).toBe(true)
      expect(mockNewRoom).toHaveBeenCalled()
    } finally {
      read.mockRestore()
      write.mockRestore()
    }
  })

  /** What the screen before a call shows as picked, no call open. */
  const shownBeforeCall = async (
    kind: 'audioinput' | 'videoinput'
  ): Promise<string | null> =>
    (await new LiveKitCallMedia().fetchDevices(kind)).activeId

  test('before a call: the microphone the call will open', async () => {
    const media = await inCall()
    await media.switchDevice('audioinput', 'headset')

    expect(await shownBeforeCall('audioinput')).toBe('headset')
  })

  test('before a call: the camera the call will open', async () => {
    const media = await inCall()
    await media.switchDevice('videoinput', 'webcam')

    expect(await shownBeforeCall('videoinput')).toBe('webcam')
  })

  test('before a call, a browser that changed the ids: found by its name', async () => {
    const media = await inCall()
    await media.switchDevice('audioinput', 'headset')
    mockGetLocalDevices.mockResolvedValue([
      info('usb', 'USB'),
      info('new-id', 'Headset')
    ])

    expect(await shownBeforeCall('audioinput')).toBe('new-id')
  })

  test('before a call, a device unplugged since: the first one', async () => {
    const media = await inCall()
    await media.switchDevice('videoinput', 'webcam')
    mockGetLocalDevices.mockResolvedValue([
      info('mac', 'Mac'),
      info('usb', 'USB')
    ])

    expect(await shownBeforeCall('videoinput')).toBe('mac')
  })

  test('before a call, nothing picked: the first one', async () => {
    expect(await shownBeforeCall('audioinput')).toBe('usb')
  })

  test('in a call, the device of the room wins over the one picked', async () => {
    const media = await inCall()
    await media.switchDevice('audioinput', 'headset')
    mockGetActiveDevice.mockReturnValue('usb')

    expect((await media.fetchDevices('audioinput')).activeId).toBe('usb')
  })
})

describe('the sound of the others', () => {
  afterEach(() => {
    mockCanPlaybackAudio = true
    mockStartAudio.mockReset()
  })

  it('is not blocked outside a call', () => {
    mockCanPlaybackAudio = false
    expect(new LiveKitCallMedia().isAudioBlocked()).toBe(false)
  })

  it('says when the browser keeps it silent', async () => {
    mockCanPlaybackAudio = false
    expect((await inCall()).isAudioBlocked()).toBe(true)
  })

  it('survives a browser that still refuses to play it', async () => {
    mockStartAudio.mockRejectedValue(new Error('NotAllowedError'))
    await expect((await inCall()).startAudio()).resolves.toBeUndefined()
    expect(mockStartAudio).toHaveBeenCalledTimes(1)
  })
})

describe('the worker of an encrypted call', () => {
  const encrypted = { ...server, isEncrypted: true }
  const terminate = jest.fn()

  beforeEach(() => {
    jest.resetAllMocks()
    localStorage.clear()
    jest.mocked(newE2eeWorker).mockReturnValue({ terminate } as never)
  })

  test('lasts as long as the call', async () => {
    const media = new LiveKitCallMedia()

    await media.connect(encrypted, noMedia)
    expect(mockNewRoom.mock.calls[0]?.[0]).toMatchObject({
      e2ee: { worker: { terminate } }
    })
    expect(terminate).not.toHaveBeenCalled()

    await media.disconnect()
    expect(terminate).toHaveBeenCalledTimes(1)
  })

  test('ends with a call that could not connect', async () => {
    mockRoomConnect.mockRejectedValue(new Error('refused'))

    const outcome = await new LiveKitCallMedia().connect(encrypted, noMedia)

    expect(outcome).toEqual({ ok: false, error: 'connection_failed' })
    expect(terminate).toHaveBeenCalledTimes(1)
  })

  test('outlives a leave while the call still connects', async () => {
    let connected = (): void => undefined
    mockRoomConnect.mockReturnValue(
      new Promise<void>(resolve => {
        connected = resolve
      })
    )
    const media = new LiveKitCallMedia()
    const connecting = media.connect(encrypted, noMedia)
    while (mockRoomConnect.mock.calls.length === 0) await Promise.resolve()

    await media.disconnect()
    expect(terminate).not.toHaveBeenCalled()

    connected()
    await connecting
    await media.disconnect()
    expect(terminate).toHaveBeenCalledTimes(1)
  })

  test('ends even when leaving the room fails', async () => {
    mockRoomDisconnect.mockRejectedValue(new Error('offline'))
    const media = new LiveKitCallMedia()
    await media.connect(encrypted, noMedia)

    await expect(media.disconnect()).rejects.toThrow('offline')

    expect(terminate).toHaveBeenCalledTimes(1)
  })

  test('a call in the clear has none', async () => {
    const media = await inCall()
    await media.disconnect()

    expect(newE2eeWorker).not.toHaveBeenCalled()
    expect(terminate).not.toHaveBeenCalled()
  })
})

describe('a disconnection of the media the user did not ask for', () => {
  const CLIENT_INITIATED = 1
  const ROOM_DELETED = 5

  beforeEach(() => {
    jest.resetAllMocks()
    mockHandlers.clear()
    mockRoomConnect.mockResolvedValue()
    // As LiveKit: leaving on purpose is reported as CLIENT_INITIATED
    mockRoomDisconnect.mockImplementation(() => {
      mockEmit('disconnected', CLIENT_INITIATED)
      return Promise.resolve()
    })
  })

  test('tells the name of the reason LiveKit gives', async () => {
    const media = await inCall()
    const listener = jest.fn()
    media.subscribeDisconnected(listener)

    mockEmit('disconnected', ROOM_DELETED)

    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledWith('ROOM_DELETED')
  })

  test('tells UNKNOWN when LiveKit gives no reason', async () => {
    const media = await inCall()
    const listener = jest.fn()
    media.subscribeDisconnected(listener)

    mockEmit('disconnected')

    expect(listener).toHaveBeenCalledWith('UNKNOWN')
  })

  test('says nothing of a disconnection the app asked for', async () => {
    const media = await inCall()
    const listener = jest.fn()
    media.subscribeDisconnected(listener)

    await media.disconnect()

    expect(mockRoomDisconnect).toHaveBeenCalled()
    expect(listener).not.toHaveBeenCalled()
  })

  test('says nothing once unsubscribed', async () => {
    const media = await inCall()
    const listener = jest.fn()
    const stop = media.subscribeDisconnected(listener)
    stop()

    mockEmit('disconnected', ROOM_DELETED)

    expect(listener).not.toHaveBeenCalled()
  })
})

describe('the captions of a call', () => {
  // A text stream of LiveKit: a segment's text arrives chunk by chunk
  const stream = (
    id: string,
    chunks: string[],
    attributes: Record<string, string> = {}
  ): unknown => ({
    info: {
      id: `stream-${id}`,
      attributes: { 'lk.segment_id': id, ...attributes }
    },
    async *[Symbol.asyncIterator]() {
      for (const chunk of chunks) yield await Promise.resolve(chunk)
    }
  })
  const speak = async (
    reader: unknown,
    identity = '@ana:x.org'
  ): Promise<void> => {
    mockTextStreamHandlers.get('lk.transcription')?.(reader, { identity })
    for (let i = 0; i < 10; i++) await Promise.resolve()
  }

  beforeEach(() => {
    jest.resetAllMocks()
    mockHandlers.clear()
    mockTextStreamHandlers.clear()
    mockRoomConnect.mockResolvedValue()
  })

  test('a segment shows its text grown chunk by chunk, once', async () => {
    const media = await inCall()

    await speak(stream('s1', ['Hel', 'lo ', 'all']))

    expect(media.captions()).toEqual([
      expect.objectContaining({ id: 's1', text: 'Hello all', isFinal: true })
    ])
  })

  test('a segment said again replaces the first version, the others stay', async () => {
    const media = await inCall()

    await speak(stream('s1', ['Hello']))
    await speak(stream('s2', ['Bye']))
    await speak(stream('s1', ['Hello all']))

    expect(media.captions().map(c => [c.id, c.text])).toEqual([
      ['s2', 'Bye'],
      ['s1', 'Hello all']
    ])
  })

  test('a segment marked not final stays not final', async () => {
    const media = await inCall()

    await speak(stream('s1', ['Hel'], { 'lk.transcription_final': 'false' }))

    expect(media.captions()[0]).toMatchObject({ text: 'Hel', isFinal: false })
  })

  test('keeps the last ten lines only', async () => {
    const media = await inCall()

    for (let i = 0; i < 12; i++)
      await speak(stream(`s${String(i)}`, [`line ${String(i)}`]))

    expect(media.captions()).toHaveLength(10)
    expect(media.captions()[9]?.text).toBe('line 11')
  })

  test('a stream that breaks keeps what was read', async () => {
    const media = await inCall()
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    const broken = {
      info: { id: 'b', attributes: { 'lk.segment_id': 'b' } },
      async *[Symbol.asyncIterator]() {
        yield await Promise.resolve('Half')
        throw new Error('cut')
      }
    }

    await speak(broken)

    expect(media.captions()[0]).toMatchObject({ id: 'b', text: 'Half' })
    warn.mockRestore()
  })
})
