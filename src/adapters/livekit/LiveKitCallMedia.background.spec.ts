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

// The camera of the screen before a call (need of 2026-11-21): a local video
// track of LiveKit, outside any room, with its own processor
interface PreviewTrack {
  attach: jest.Mock
  detach: jest.Mock
  stop: jest.Mock
  setProcessor: jest.Mock<Promise<void>, [unknown]>
  stopProcessor: jest.Mock<Promise<void>, []>
  getProcessor: () => unknown
}
let mockPreviewTracks: PreviewTrack[] = []
let mockPreviewBlurFails = false
const mockCreateLocalVideoTrack = jest.fn<Promise<PreviewTrack>, [unknown]>()

function previewTrack(): PreviewTrack {
  let processor: unknown
  const track: PreviewTrack = {
    attach: jest.fn(),
    detach: jest.fn(),
    stop: jest.fn(),
    setProcessor: jest.fn((given: unknown) => {
      if (mockPreviewBlurFails) {
        return Promise.reject(new Error('model not loaded'))
      }
      processor = given
      return Promise.resolve()
    }),
    stopProcessor: jest.fn(() => {
      processor = undefined
      return Promise.resolve()
    }),
    getProcessor: () => processor
  }
  mockPreviewTracks.push(track)
  return track
}

jest.mock('./e2eeWorker', () => ({ newE2eeWorker: jest.fn() }))
jest.mock('livekit-client', () => ({
  createLocalVideoTrack: (options: unknown) =>
    mockCreateLocalVideoTrack(options),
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
    registerTextStreamHandler = (): void => undefined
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
  mockPreviewTracks = []
  mockPreviewBlurFails = false
  mockCreateLocalVideoTrack.mockImplementation(() =>
    Promise.resolve(previewTrack())
  )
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

/*
 * Need (Clément, 2026-11-21, the pre-join of Meet): the screen before a call
 * shows the camera as the call will send it, blur included; picking a blur
 * there changes the picture at once. The camera of that screen is opened
 * outside any call (`openCameraPreview`), one at a time, and put out by its
 * `close`. A refused camera is null; a blur that cannot start leaves the
 * preview clear.
 */
describe('the camera of the screen before a call', () => {
  const blurStrong = (): void => {
    localStorage.setItem(KEY, JSON.stringify({ type: 'blur', blurRadius: 20 }))
  }

  it('opens the camera asked, clear when no effect is kept, without loading the blur', async () => {
    const media = new LiveKitCallMedia()

    const preview = await media.openCameraPreview('cam2')

    expect(preview).not.toBeNull()
    expect(mockCreateLocalVideoTrack).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(mockCreateLocalVideoTrack.mock.calls[0])).toContain(
      'cam2'
    )
    expect(mockModuleLoaded).not.toHaveBeenCalled()
    expect(mockPreviewTracks[0]?.setProcessor).not.toHaveBeenCalled()
  })

  it('opens the camera of the browser when none is asked', async () => {
    const preview = await new LiveKitCallMedia().openCameraPreview()

    expect(preview).not.toBeNull()
    expect(mockPreviewTracks).toHaveLength(1)
  })

  it('shows the blur kept by this browser, with its strength', async () => {
    blurStrong()

    await new LiveKitCallMedia().openCameraPreview()

    expect(mockBackgroundProcessor).toHaveBeenCalledWith(
      expect.objectContaining({ mode: 'background-blur', blurRadius: 20 })
    )
    expect(mockPreviewTracks[0]?.setProcessor).toHaveBeenCalledTimes(1)
  })

  it('plays in the video it is given, until detached', async () => {
    const preview = await new LiveKitCallMedia().openCameraPreview()
    const video = document.createElement('video')

    const detach = preview?.attach(video)

    expect(mockPreviewTracks[0]?.attach).toHaveBeenCalledWith(video)
    expect(mockPreviewTracks[0]?.detach).not.toHaveBeenCalled()
    detach?.()
    expect(mockPreviewTracks[0]?.detach).toHaveBeenCalledWith(video)
  })

  it('close puts the camera out; twice is harmless', async () => {
    const preview = await new LiveKitCallMedia().openCameraPreview()

    preview?.close()

    expect(mockPreviewTracks[0]?.stop).toHaveBeenCalled()
    expect(() => preview?.close()).not.toThrow()
  })

  it('close stops the blur with the camera', async () => {
    blurStrong()
    const preview = await new LiveKitCallMedia().openCameraPreview()

    preview?.close()

    await Promise.resolve()
    expect(mockPreviewTracks[0]?.stopProcessor).toHaveBeenCalled()
    expect(mockPreviewTracks[0]?.stop).toHaveBeenCalled()
  })

  it('one preview at a time: opening another puts the former out', async () => {
    const media = new LiveKitCallMedia()
    await media.openCameraPreview('cam1')

    await media.openCameraPreview('cam2')

    expect(mockPreviewTracks).toHaveLength(2)
    expect(mockPreviewTracks[0]?.stop).toHaveBeenCalled()
    expect(mockPreviewTracks[1]?.stop).not.toHaveBeenCalled()
  })

  /*
   * Need (2026-11-22): the user changes camera quickly. The first camera
   * asked answers after the second: the second, the latest asked, is the one
   * on screen and stays lit; the late first one is put out.
   */
  async function changeCameraQuickly(): Promise<{
    media: LiveKitCallMedia
    latest: Awaited<ReturnType<LiveKitCallMedia['openCameraPreview']>>
    lateTrack: PreviewTrack
    latestTrack: PreviewTrack
  }> {
    const lateTrack = previewTrack()
    const latestTrack = previewTrack()
    let answerLate = (): void => undefined
    mockCreateLocalVideoTrack.mockImplementation(options =>
      JSON.stringify(options).includes('cam1')
        ? new Promise(resolve => {
            answerLate = (): void => {
              resolve(lateTrack)
            }
          })
        : Promise.resolve(latestTrack)
    )
    const media = new LiveKitCallMedia()
    const former = media.openCameraPreview('cam1')
    const latest = await media.openCameraPreview('cam2')
    answerLate()
    await former
    return { media, latest, lateTrack, latestTrack }
  }

  it('a camera changed quickly: the latest asked stays lit, the late former one is put out', async () => {
    const { latest, lateTrack, latestTrack } = await changeCameraQuickly()

    expect(latest).not.toBeNull()
    expect(latestTrack.stop).not.toHaveBeenCalled()
    expect(lateTrack.stop).toHaveBeenCalled()
  })

  it('a camera changed quickly: a blur picked after shows on the latest asked', async () => {
    const { media, lateTrack, latestTrack } = await changeCameraQuickly()

    expect(await media.setBackgroundEffect('blur-light')).toBe(true)

    expect(latestTrack.setProcessor).toHaveBeenCalledTimes(1)
    expect(lateTrack.setProcessor).not.toHaveBeenCalled()
  })

  it('a camera the browser refuses is null, and throws nothing', async () => {
    mockCreateLocalVideoTrack.mockRejectedValue(
      new DOMException('Permission denied', 'NotAllowedError')
    )

    expect(await new LiveKitCallMedia().openCameraPreview()).toBeNull()
  })

  it('a blur that cannot start leaves the preview clear, the camera still shown', async () => {
    blurStrong()
    mockPreviewBlurFails = true

    const preview = await new LiveKitCallMedia().openCameraPreview()

    expect(preview).not.toBeNull()
    expect(mockPreviewTracks[0]?.stop).not.toHaveBeenCalled()
  })

  it('a browser that cannot process video shows the camera clear', async () => {
    mockIsSupported = false
    blurStrong()

    const preview = await new LiveKitCallMedia().openCameraPreview()

    expect(preview).not.toBeNull()
    expect(mockPreviewTracks[0]?.setProcessor).not.toHaveBeenCalled()
  })

  it('a blur picked while the preview is open shows in it at once, and is kept', async () => {
    const media = new LiveKitCallMedia()
    await media.openCameraPreview()

    expect(await media.setBackgroundEffect('blur-light')).toBe(true)

    expect(mockBackgroundProcessor).toHaveBeenCalledWith(
      expect.objectContaining({ mode: 'background-blur', blurRadius: 10 })
    )
    expect(mockPreviewTracks[0]?.setProcessor).toHaveBeenCalledTimes(1)
    expect(mockPreviewTracks[0]?.getProcessor()).toBeDefined()
    expect(stored()).toEqual({ type: 'blur', blurRadius: 10 })
  })

  it('« No background effect » clears the open preview', async () => {
    blurStrong()
    const media = new LiveKitCallMedia()
    await media.openCameraPreview()

    expect(await media.setBackgroundEffect('none')).toBe(true)

    expect(mockPreviewTracks[0]?.stopProcessor).toHaveBeenCalledTimes(1)
    expect(mockPreviewTracks[0]?.getProcessor()).toBeUndefined()
    expect(media.backgroundEffect()).toBe('none')
  })

  it('a blur that cannot start on the preview is refused, and nothing is kept', async () => {
    const media = new LiveKitCallMedia()
    await media.openCameraPreview()
    mockPreviewBlurFails = true

    expect(await media.setBackgroundEffect('blur-strong')).toBe(false)

    expect(localStorage.getItem(KEY)).toBeNull()
    expect(media.backgroundEffect()).toBe('none')
  })

  it('a preview already put out is left alone by a later pick, which is still kept', async () => {
    const media = new LiveKitCallMedia()
    const preview = await media.openCameraPreview()
    preview?.close()

    expect(await media.setBackgroundEffect('blur-light')).toBe(true)

    expect(mockPreviewTracks[0]?.setProcessor).not.toHaveBeenCalled()
    expect(media.backgroundEffect()).toBe('blur-light')
  })

  it('the call that follows starts with the effect picked on the preview', async () => {
    const media = new LiveKitCallMedia()
    const preview = await media.openCameraPreview()
    await media.setBackgroundEffect('blur-strong')
    preview?.close()

    await media.connect(server, withCamera)

    expect(mockSetProcessor).toHaveBeenCalledTimes(1)
    expect(media.backgroundEffect()).toBe('blur-strong')
  })
})
