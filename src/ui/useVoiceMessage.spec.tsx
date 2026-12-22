/** @jest-environment jsdom */
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor
} from '@testing-library/react'

import { controlFrames, stylesOf, type Frames } from '@/test/animationFrames'
import { aMessage } from '@/test/builders'
import type * as Mocks from '@/test/chatPaneMocks'
import {
  anInfo,
  channel,
  composerField,
  renderPane,
  setUpChatPaneSpec
} from '@/test/chatPaneSpec'

jest.mock(
  'react-router',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').routerMock
)
jest.mock(
  './useI18n',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').i18nMock
)

let level = 0
let isAnalysisBroken = false
let contexts: FakeAudioContext[] = []
let frames: Frames
let microphone: jest.Mock
let tracks: { stop: jest.Mock }[] = []
let startedRecorders = 0
const drawn: string[] = []

const sample =
  (kind: 'byte' | 'float', isTime: boolean) =>
  (data: Uint8Array | Float32Array) => {
    for (let at = 0; at < data.length; at += 1) {
      const swing = at % 2 === 0 ? level : -level
      if (kind === 'byte') data[at] = isTime ? 128 + swing * 127 : level * 255
      else data[at] = isTime ? swing : -100 + level * 100
    }
  }

const analyser = {
  fftSize: 2048,
  frequencyBinCount: 1024,
  smoothingTimeConstant: 0,
  minDecibels: -100,
  maxDecibels: 0,
  connect: (): void => undefined,
  disconnect: (): void => undefined,
  getByteTimeDomainData: sample('byte', true),
  getByteFrequencyData: sample('byte', false),
  getFloatTimeDomainData: sample('float', true),
  getFloatFrequencyData: sample('float', false)
}

class FakeAudioContext {
  state = 'running'
  close = jest.fn(() => Promise.resolve())
  resume = (): Promise<void> => Promise.resolve()
  createMediaStreamSource = (): object => ({
    connect: (): void => undefined,
    disconnect: (): void => undefined
  })
  createAnalyser = (): typeof analyser => ({ ...analyser })
  decodeAudioData = (): Promise<never> => Promise.reject(new Error('no sound'))
  constructor() {
    if (isAnalysisBroken) throw new Error('AudioContext is not available')
    contexts.push(this)
  }
}

class Recorder {
  static isTypeSupported = (): boolean => true
  mimeType = 'audio/webm'
  readonly stream: { getTracks: () => unknown[] }
  private readonly stops: (() => void)[] = []
  constructor(stream: { getTracks: () => unknown[] }) {
    this.stream = stream
  }
  addEventListener = (type: string, listener: () => void): void => {
    if (type === 'stop') this.stops.push(listener)
  }
  start = (): void => {
    startedRecorders += 1
  }
  stop = (): void => {
    for (const listener of this.stops) listener()
  }
}

beforeEach(() => {
  level = 0
  isAnalysisBroken = false
  contexts = []
  drawn.length = 0
  tracks = []
  startedRecorders = 0
  microphone = jest.fn(() => {
    const track = { stop: jest.fn() }
    tracks.push(track)
    return Promise.resolve({ getTracks: () => [track] })
  })
  frames = controlFrames()
  const context = new Proxy(
    {},
    {
      get: (_target, name: string) => () => {
        drawn.push(name)
      },
      set: () => true
    }
  )
  jest
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockImplementation(() => context as never)
  Object.defineProperty(globalThis, 'AudioContext', {
    value: FakeAudioContext,
    configurable: true,
    writable: true
  })
  Object.defineProperty(globalThis, 'MediaRecorder', {
    value: Recorder,
    configurable: true
  })
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia: microphone },
    configurable: true
  })
  Blob.prototype.arrayBuffer = () => Promise.resolve(new ArrayBuffer(0))
})

afterEach(() => {
  frames.restore()
  jest.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'mediaDevices')
  Reflect.deleteProperty(globalThis, 'MediaRecorder')
  Reflect.deleteProperty(globalThis, 'AudioContext')
})

const record = async (): Promise<ReturnType<typeof renderPane>> => {
  const pane = renderPane({
    room: channel(),
    info: anInfo(),
    messages: [aMessage()]
  })
  fireEvent.click(await screen.findByRole('button', { name: 'voice.record' }))
  await screen.findByTestId('voice-recorder')
  return pane
}

const isAnalysisOpen = (): boolean =>
  contexts.some(context => context.close.mock.calls.length === 0)

describe('a voice message being recorded, its waveform and halos follow the microphone', () => {
  setUpChatPaneSpec()

  it('paints the waveform and moves the halos with the volume of the microphone', async () => {
    await record()
    const halo = screen.getByTestId('voice-halo')

    frames.run(60)
    const quiet = stylesOf(halo)
    level = 1
    frames.run(60)

    expect(drawn.length).toBeGreaterThan(0)
    const loud = stylesOf(halo)
    expect(
      loud.some((value, at) => Math.abs(value - (quiet[at] ?? 0)) > 0.05)
    ).toBe(true)
    level = 0
    frames.run(600)
    stylesOf(halo).forEach((value, at) => {
      expect(value).toBeCloseTo(quiet[at] ?? 0, 1)
    })
  })

  it('keeps the microphone on Send, and Cancel as a text', async () => {
    await record()

    const send = screen.getByRole('button', { name: 'common.send' })
    expect(send.querySelector('svg')?.getAttribute('width')).toBe('24')
    const cancel = screen.getByTestId('voice-cancel')
    const text = cancel.textContent.trim()
    expect(text).not.toBe('')
    expect(screen.getByRole('button', { name: new RegExp(text) })).toBe(cancel)
    expect(screen.getByTestId('voice-elapsed').textContent).toMatch(/^\d:\d\d$/)
  })
})

describe('the sound analysis of a voice message is closed when the recording ends', () => {
  setUpChatPaneSpec()

  it('opens one while recording, and closes it on cancel', async () => {
    await record()
    expect(isAnalysisOpen()).toBe(true)

    fireEvent.click(screen.getByTestId('voice-cancel'))

    await waitFor(() => {
      expect(screen.queryByTestId('voice-recorder')).toBeNull()
    })
    expect(isAnalysisOpen()).toBe(false)
    expect(contexts.length).toBeGreaterThan(0)
  })

  it('closes it on send, and the message goes', async () => {
    const pane = await record()
    expect(isAnalysisOpen()).toBe(true)

    fireEvent.click(screen.getByTestId('voice-send'))

    await waitFor(() => {
      expect(
        pane.analytics.events.some(event => event.name === 'voice_message_sent')
      ).toBe(true)
    })
    await waitFor(() => {
      expect(isAnalysisOpen()).toBe(false)
    })
    expect(contexts.length).toBeGreaterThan(0)
  })

  it('closes it when the room changes', async () => {
    const pane = await record()

    pane.reopen()

    await waitFor(() => {
      expect(screen.queryByTestId('voice-recorder')).toBeNull()
    })
    expect(isAnalysisOpen()).toBe(false)
    expect(contexts.length).toBeGreaterThan(0)
  })

  it('closes it on unmount, and the frame loop stops', async () => {
    await record()
    frames.run(2)

    cleanup()

    expect(isAnalysisOpen()).toBe(false)
    expect(contexts.length).toBeGreaterThan(0)
    frames.run(1)
    expect(frames.pending()).toBe(0)
  })
})

describe('a voice message with no sound analysis', () => {
  setUpChatPaneSpec()

  beforeEach(() => {
    isAnalysisBroken = true
  })

  it('still records and cancels, and gives the composer back', async () => {
    await record()
    frames.run(5)

    fireEvent.click(screen.getByTestId('voice-cancel'))

    await waitFor(() => {
      expect(screen.queryByTestId('voice-recorder')).toBeNull()
    })
    expect(composerField()).toBeTruthy()
  })

  it('still sends', async () => {
    const pane = await record()
    frames.run(5)

    fireEvent.click(screen.getByTestId('voice-send'))

    await waitFor(() => {
      expect(
        pane.analytics.events.some(event => event.name === 'voice_message_sent')
      ).toBe(true)
    })
    await waitFor(() => {
      expect(screen.queryByTestId('voice-recorder')).toBeNull()
    })
  })

  it('still records when the browser has no AudioContext at all', async () => {
    Reflect.deleteProperty(globalThis, 'AudioContext')
    await record()
    frames.run(5)

    fireEvent.click(screen.getByTestId('voice-cancel'))

    await waitFor(() => {
      expect(screen.queryByTestId('voice-recorder')).toBeNull()
    })
  })
})

const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 50))
  })

const clickMicrophone = async (): Promise<ReturnType<typeof renderPane>> => {
  const pane = renderPane({
    room: channel(),
    info: anInfo(),
    messages: [aMessage()]
  })
  fireEvent.click(await screen.findByRole('button', { name: 'voice.record' }))
  return pane
}

const noMicrophoneStaysOpen = (): void => {
  expect(startedRecorders).toBe(0)
  expect(tracks.every(track => track.stop.mock.calls.length > 0)).toBe(true)
}

describe('a voice message whose bar is still loading', () => {
  setUpChatPaneSpec()

  it('opens the microphone only once the bar is ready, and puts the focus on Send', async () => {
    await clickMicrophone()
    expect(microphone).not.toHaveBeenCalled()

    await screen.findByTestId('voice-recorder')
    await waitFor(() => {
      expect(microphone).toHaveBeenCalledTimes(1)
    })
    await waitFor(() => {
      frames.run(1)
      expect(document.activeElement).toBe(screen.getByTestId('voice-send'))
    })
  })

  it('starts no recording when the room changes meanwhile', async () => {
    const pane = await clickMicrophone()

    pane.reopen()
    await settle()

    expect(screen.queryByTestId('voice-recorder')).toBeNull()
    noMicrophoneStaysOpen()
  })

  it('starts no recording when the pane is gone meanwhile', async () => {
    await clickMicrophone()

    cleanup()
    await settle()

    noMicrophoneStaysOpen()
  })
})

describe('a voice message started twice, or left while the microphone answers', () => {
  setUpChatPaneSpec()

  it('keeps one recording after two quick clicks, and no track stays live after Cancel', async () => {
    renderPane({ room: channel(), info: anInfo(), messages: [aMessage()] })
    const record = await screen.findByRole('button', { name: 'voice.record' })

    fireEvent.click(record)
    fireEvent.click(record)
    await screen.findByTestId('voice-recorder')
    await settle()

    expect(startedRecorders).toBe(1)
    fireEvent.click(screen.getByTestId('voice-cancel'))
    await waitFor(() => {
      expect(screen.queryByTestId('voice-recorder')).toBeNull()
    })
    await settle()
    expect(tracks.length).toBeGreaterThan(0)
    expect(tracks.every(track => track.stop.mock.calls.length > 0)).toBe(true)
  })

  describe('while getUserMedia is still pending', () => {
    let answer = (): void => undefined

    beforeEach(() => {
      microphone.mockImplementation(
        () =>
          new Promise(resolve => {
            answer = () => {
              const track = { stop: jest.fn() }
              tracks.push(track)
              resolve({ getTracks: () => [track] })
            }
          })
      )
    })

    const isMicrophoneAsked = (): Promise<void> =>
      waitFor(() => {
        expect(microphone).toHaveBeenCalledTimes(1)
      })

    it('records nothing and stops the tracks when the room changes', async () => {
      const pane = await clickMicrophone()
      await isMicrophoneAsked()

      pane.reopen()
      answer()
      await settle()

      expect(screen.queryByTestId('voice-recorder')).toBeNull()
      expect(tracks).toHaveLength(1)
      noMicrophoneStaysOpen()
    })

    it('records nothing and stops the tracks when the pane is gone', async () => {
      await clickMicrophone()
      await isMicrophoneAsked()

      cleanup()
      answer()
      await settle()

      expect(tracks).toHaveLength(1)
      noMicrophoneStaysOpen()
    })
  })
})
