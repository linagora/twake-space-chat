/** @jest-environment jsdom */
import { DEFAULT_CALL_CHOICE } from '@/domain/call'
import { STORAGE_KEYS } from '@/domain/extensions'

import { LiveKitCallMedia } from './LiveKitCallMedia'

/*
 * Need (#1115, Clément 2026-11-16): the camera background blurred in a call,
 * with what Meet does (same library, @livekit/track-processors 0.7.2, same
 * strengths: light 10, strong 20, same self-hosted wasm and model under
 * /assets/mediapipe/), and the choice kept by this browser for the next calls.
 * The library is loaded on the first use only, never for a call without blur.
 * Ported from Meet (MIT, DINUM/Etalab): blur/index.ts,
 * UnifiedBackgroundTrackProcessor.ts, EffectsConfiguration.tsx.
 */
const mockModuleLoaded = jest.fn()
const mockBackgroundProcessor = jest.fn<unknown, [unknown]>()
const mockUpdateTransformerOptions = jest.fn<Promise<void>, [unknown]>()
let mockIsSupported = true

jest.mock(
  '@livekit/track-processors',
  () => {
    mockModuleLoaded()
    return {
      ProcessorWrapper: { hasModernApiSupport: true },
      supportsBackgroundProcessors: () => mockIsSupported,
      BackgroundProcessor: (options: unknown) => {
        mockBackgroundProcessor(options)
        return {
          name: 'background-blur',
          init: jest.fn(),
          restart: jest.fn(),
          destroy: jest.fn(),
          updateTransformerOptions: mockUpdateTransformerOptions
        }
      }
    }
  },
  { virtual: true }
)

const mockSetProcessor = jest.fn<Promise<void>, [unknown]>()
const mockStopProcessor = jest.fn<Promise<void>, []>()
let mockProcessor: unknown
let mockCameraTrack: object | undefined

const cameraTrack = (): object => ({
  setProcessor: (processor: unknown) => {
    mockProcessor = processor
    return mockSetProcessor(processor)
  },
  stopProcessor: () => {
    mockProcessor = undefined
    return mockStopProcessor()
  },
  getProcessor: () => mockProcessor
})

jest.mock('./e2eeWorker', () => ({ newE2eeWorker: jest.fn() }))
jest.mock('livekit-client', () => ({
  BaseKeyProvider: Object,
  RoomEvent: {},
  Track: { Kind: {}, Source: { Camera: 'camera', ScreenShare: 'screen' } },
  supportsAudioOutputSelection: () => false,
  Room: class {
    static getLocalDevices(): Promise<MediaDeviceInfo[]> {
      return Promise.resolve([])
    }
    localParticipant = {
      setMicrophoneEnabled: (): Promise<void> => Promise.resolve(),
      setCameraEnabled: (isOn: boolean): Promise<unknown> => {
        mockCameraTrack = isOn ? cameraTrack() : undefined
        return Promise.resolve(
          mockCameraTrack ? { track: mockCameraTrack } : undefined
        )
      },
      getTrackPublication: (): unknown =>
        mockCameraTrack ? { track: mockCameraTrack } : undefined
    }
    on = (): void => undefined
    setE2EEEnabled = (): Promise<void> => Promise.resolve()
    connect = (): Promise<void> => Promise.resolve()
    disconnect = (): Promise<void> => Promise.resolve()
  }
}))

const server = { url: 'wss://livekit.test', token: 'token', isEncrypted: false }
const withCamera = { ...DEFAULT_CALL_CHOICE, withCamera: true }
const noCamera = { ...DEFAULT_CALL_CHOICE, withCamera: false }
const KEY = STORAGE_KEYS.callBackground
const stored = (): unknown => JSON.parse(localStorage.getItem(KEY) ?? 'null')

beforeEach(() => {
  jest.resetAllMocks()
  localStorage.clear()
  mockIsSupported = true
  mockProcessor = undefined
  mockCameraTrack = undefined
  mockSetProcessor.mockResolvedValue(undefined)
  mockStopProcessor.mockResolvedValue(undefined)
  mockUpdateTransformerOptions.mockResolvedValue(undefined)
})

describe('the background of the camera in a call', () => {
  it('keeps its choice under a key of this browser, never loads the library for a call without blur', async () => {
    expect(STORAGE_KEYS.callBackground).toBe('twake-chat.call-background')
    const media = new LiveKitCallMedia()

    expect(media.backgroundEffect()).toBe('none')
    await media.connect(server, withCamera)

    expect(mockModuleLoaded).not.toHaveBeenCalled()
    expect(mockSetProcessor).not.toHaveBeenCalled()
  })

  it('a call starts blurred with the choice kept, from the files of our own origin', async () => {
    localStorage.setItem(KEY, JSON.stringify({ type: 'blur', blurRadius: 20 }))
    const media = new LiveKitCallMedia()

    await media.connect(server, withCamera)

    expect(media.backgroundEffect()).toBe('blur-strong')
    expect(mockBackgroundProcessor).toHaveBeenCalledTimes(1)
    expect(mockBackgroundProcessor).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'background-blur',
        blurRadius: 20,
        assetPaths: {
          tasksVisionFileSet: expect.stringMatching(
            /^\/assets\/mediapipe\/wasm\//
          ) as string,
          modelAssetPath:
            '/assets/mediapipe/models/selfie_segmenter_landscape.tflite'
        }
      })
    )
    expect(mockSetProcessor).toHaveBeenCalledTimes(1)
  })

  it('light blur in a call: processes the camera and keeps the choice', async () => {
    const media = new LiveKitCallMedia()
    await media.connect(server, withCamera)

    expect(await media.setBackgroundEffect('blur-light')).toBe(true)

    expect(mockBackgroundProcessor).toHaveBeenCalledWith(
      expect.objectContaining({ mode: 'background-blur', blurRadius: 10 })
    )
    expect(mockSetProcessor).toHaveBeenCalledTimes(1)
    expect(stored()).toEqual({ type: 'blur', blurRadius: 10 })
    expect(media.backgroundEffect()).toBe('blur-light')
  })

  it('a stronger blur changes the processor in place, one only stays on the camera', async () => {
    const media = new LiveKitCallMedia()
    await media.connect(server, withCamera)
    await media.setBackgroundEffect('blur-light')

    expect(await media.setBackgroundEffect('blur-strong')).toBe(true)

    expect(mockSetProcessor).toHaveBeenCalledTimes(1)
    expect(mockUpdateTransformerOptions).toHaveBeenCalledWith(
      expect.objectContaining({ blurRadius: 20 })
    )
    expect(stored()).toEqual({ type: 'blur', blurRadius: 20 })
  })

  it('turned off: the processor stops and the next calls start clear', async () => {
    const media = new LiveKitCallMedia()
    await media.connect(server, withCamera)
    await media.setBackgroundEffect('blur-light')

    expect(await media.setBackgroundEffect('none')).toBe(true)

    expect(mockStopProcessor).toHaveBeenCalledTimes(1)
    expect(media.backgroundEffect()).toBe('none')
    expect(localStorage.getItem(KEY) ?? 'null').toMatch(/^(null|"none"|\{\})$/)
  })

  it('chosen before the call or with the camera off: kept, applied when the camera turns on', async () => {
    const media = new LiveKitCallMedia()
    expect(await media.setBackgroundEffect('blur-light')).toBe(true)
    await media.connect(server, noCamera)
    expect(mockSetProcessor).not.toHaveBeenCalled()

    await media.setCamera(true)

    expect(mockSetProcessor).toHaveBeenCalledTimes(1)
    expect(media.backgroundEffect()).toBe('blur-light')
  })

  it('a browser that cannot process video: no choice offered, nothing kept, the call goes on clear', async () => {
    mockIsSupported = false
    localStorage.setItem(KEY, JSON.stringify({ type: 'blur', blurRadius: 10 }))
    const media = new LiveKitCallMedia()

    expect(await media.supportsBackgroundEffect()).toBe(false)
    expect(await media.connect(server, withCamera)).toEqual({ ok: true })
    expect(mockSetProcessor).not.toHaveBeenCalled()

    localStorage.clear()
    expect(await media.setBackgroundEffect('blur-strong')).toBe(false)
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('a supported browser says so', async () => {
    expect(await new LiveKitCallMedia().supportsBackgroundEffect()).toBe(true)
  })

  it('a blur that cannot start does not stop the call, the camera stays clear', async () => {
    localStorage.setItem(KEY, JSON.stringify({ type: 'blur', blurRadius: 10 }))
    mockSetProcessor.mockRejectedValue(new Error('model not loaded'))
    const media = new LiveKitCallMedia()

    expect(await media.connect(server, withCamera)).toEqual({ ok: true })
  })

  it('a damaged value reads as no effect', () => {
    localStorage.setItem(KEY, '{nope')

    expect(new LiveKitCallMedia().backgroundEffect()).toBe('none')
  })
})
