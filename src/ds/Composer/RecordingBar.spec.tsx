/** @jest-environment jsdom */
import { fireEvent, screen, within } from '@testing-library/react'

import { Icon, Send } from '@linagora/twake-icons'

import { Mic } from '@/ds/icons'
import {
  controlFrames,
  reducedMotion,
  stylesOf,
  type Frames
} from '@/test/animationFrames'
import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { RecordingBar } from './RecordingBar'

const bar = (
  props: Partial<Parameters<typeof RecordingBar>[0]> = {}
): React.ReactElement => (
  <RecordingBar
    time="0:13"
    recordingLabel="Recording 0:13"
    cancelLabel="Cancel"
    sendLabel="Send"
    sendTooltip="Send the voice message"
    readLevel={() => 0}
    onCancel={() => undefined}
    onSend={() => undefined}
    {...props}
  />
)

const drawn: string[] = []
let frames: Frames
let restoreMotion = (): void => undefined

beforeEach(() => {
  drawn.length = 0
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
})

afterEach(() => {
  frames.restore()
  restoreMotion()
  restoreMotion = () => undefined
  jest.restoreAllMocks()
})

const svgOf = (element: HTMLElement): string =>
  element.querySelector('svg')?.innerHTML ?? ''

describe('the bar of a voice message being recorded', () => {
  it('keeps the microphone on the round button, as a 24 px icon, never the paper plane', () => {
    renderWithTheme(bar())

    const send = screen.getByRole('button', { name: 'Send' })
    const icon = send.querySelector('svg')
    expect(icon?.getAttribute('width')).toBe('24')
    const mic = renderWithTheme(<Icon icon={Mic} size={24} />).container
    const plane = renderWithTheme(<Icon icon={Send} size={24} />).container
    expect(svgOf(send)).toBe(svgOf(mic))
    expect(svgOf(send)).not.toBe(svgOf(plane))
  })

  it('still sends on a click of Send, which explains itself in a tooltip', async () => {
    const onSend = jest.fn()
    renderWithTheme(bar({ onSend }))

    const send = screen.getByRole('button', { name: 'Send' })
    fireEvent.click(send)
    expect(onSend).toHaveBeenCalledTimes(1)
    fireEvent.mouseOver(send)
    expect(
      await screen.findByText('Send the voice message', {}, { timeout: 2000 })
    ).toBeTruthy()
  })

  it('has « Cancel » as a text button whose name holds its visible text', () => {
    const onCancel = jest.fn()
    renderWithTheme(bar({ onCancel }))

    const cancel = screen.getByTestId('voice-cancel')
    const text = cancel.textContent.trim()
    expect(text).not.toBe('')
    expect(cancel.querySelector('svg')).toBeNull()
    expect(screen.getByRole('button', { name: new RegExp(text) })).toBe(cancel)
    fireEvent.click(cancel)
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('shows the time, and tells assistive technology « Recording 0:13 »', () => {
    renderWithTheme(bar())

    const recorder = screen.getByTestId('voice-recorder')
    expect(screen.getByTestId('voice-elapsed').textContent).toContain('0:13')
    expect(
      within(recorder).queryByLabelText('Recording 0:13') ??
        within(recorder).queryByText('Recording 0:13')
    ).not.toBeNull()
  })
})

describe('the live waveform and the halos of a voice message', () => {
  it('draws the waveform on a decorative canvas, hidden from assistive technology', () => {
    renderWithTheme(bar({ readLevel: () => 0.6 }))

    const wave = screen.getByTestId('voice-waveform')
    expect(wave.tagName).toBe('CANVAS')
    expect(wave.getAttribute('aria-hidden')).toBe('true')
    frames.run(3)
    expect(drawn.length).toBeGreaterThan(0)
  })

  it('has two halos behind the round button, decorative and out of the way of the pointer', () => {
    renderWithTheme(bar())

    const halo = screen.getByTestId('voice-halo')
    expect(halo.getAttribute('aria-hidden')).toBe('true')
    expect(getComputedStyle(halo).pointerEvents).toBe('none')
    expect(halo.children).toHaveLength(2)
  })

  it('reads the volume once per animation frame', () => {
    const readLevel = jest.fn(() => 0.5)
    renderWithTheme(bar({ readLevel }))

    frames.run(1)
    const first = readLevel.mock.calls.length
    expect(first).toBeGreaterThan(0)
    frames.run(5)
    expect(readLevel.mock.calls.length - first).toBe(5)
  })

  it('grows the halos with the volume and settles them in silence', () => {
    let level = 0
    renderWithTheme(bar({ readLevel: () => level }))
    const halo = screen.getByTestId('voice-halo')

    frames.run(60)
    const quiet = stylesOf(halo)
    level = 1
    frames.run(60)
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

  it('moves the halos by transform alone', () => {
    let level = 0
    renderWithTheme(bar({ readLevel: () => level }))
    const halo = screen.getByTestId('voice-halo')
    level = 1
    frames.run(60)

    const styles = [halo, ...halo.querySelectorAll('*')].map(
      element => element.getAttribute('style') ?? ''
    )
    for (const style of styles) {
      expect(style).not.toMatch(/(^|;|\s)(width|height|top|left|margin)\s*:/)
    }
  })

  it('keeps the halos at a fixed size when the user asks for less motion', () => {
    restoreMotion = reducedMotion(true)
    let level = 0
    renderWithTheme(bar({ readLevel: () => level }))
    const halo = screen.getByTestId('voice-halo')

    frames.run(30)
    const quiet = stylesOf(halo)
    level = 1
    frames.run(60)
    expect(stylesOf(halo)).toEqual(quiet)
  })

  it('stops blinking the red dot when the user asks for less motion', () => {
    restoreMotion = reducedMotion(true)
    renderWithTheme(bar())

    const recorder = screen.getByTestId('voice-recorder')
    for (const element of [recorder, ...recorder.querySelectorAll('*')]) {
      expect(['', 'none']).toContain(getComputedStyle(element).animationName)
    }
  })

  it('stops reading the volume once the bar is gone', () => {
    const readLevel = jest.fn(() => 0.5)
    const { unmount } = renderWithTheme(bar({ readLevel }))
    frames.run(2)

    unmount()
    const before = readLevel.mock.calls.length
    frames.run(1)
    expect(readLevel.mock.calls.length).toBe(before)
    expect(frames.pending()).toBe(0)
  })

  it('does not draw again from a new render of the bar', () => {
    const readLevel = jest.fn(() => 0.5)
    const { rerender } = renderWithTheme(bar({ readLevel, time: '0:13' }))
    frames.run(1)
    rerender(themed(bar({ readLevel, time: '0:14' })))

    frames.run(1)
    expect(frames.pending()).toBe(1)
  })
})

describe('the bar of a voice message, its band above', () => {
  it('keeps 8 px above, one spacing unit of the theme', () => {
    renderWithTheme(bar())

    expect(
      getComputedStyle(screen.getByTestId('voice-recorder')).paddingTop
    ).toBe('var(--twake-spacing)')
  })
})
