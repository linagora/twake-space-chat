/** @jest-environment jsdom */
// The voice message bubble as Clément designed it (2026-11-13): the play
// button is a round blue disc with a white icon; the bars are blue
// where played and pale blue for the rest; the duration reads « 00:00 »
// under the waveform. Test ids: `voice-play` (the disc), `voice-bar` (each
// bar), `voice-waveform`, `voice-time`.
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor
} from '@testing-library/react'

import { BLUE, ON_BLUE } from '@/test/badge'
import { renderWithTheme } from '@/test/renderWithTheme'
import { DESKTOP, PHONE, valueOf } from '@/test/touchScreen'

import { VoicePlayer, type VoicePlayerProps } from './VoicePlayer'

const clock = (milliseconds: number): string => {
  const total = Math.round(milliseconds / 1000)
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

function renderPlayerWithUnmount(props: Partial<VoicePlayerProps> = {}): {
  unmount: () => void
} {
  return renderWithTheme(
    <VoicePlayer
      src="blob:voice"
      duration={10_000}
      bars={[0.5, 0.5, 0.5, 0.5]}
      playLabel="Play"
      pauseLabel="Pause"
      positionLabel="Position"
      formatTime={clock}
      {...props}
    />
  )
}

function renderPlayer(props: Partial<VoicePlayerProps> = {}): void {
  renderPlayerWithUnmount(props)
}

const colour = (element: HTMLElement): string =>
  getComputedStyle(element).backgroundColor

describe('VoicePlayer', () => {
  beforeEach(() => {
    // jsdom does not implement media playback
    jest
      .spyOn(HTMLMediaElement.prototype, 'pause')
      .mockImplementation(() => undefined)
  })
  afterEach(() => {
    cleanup()
    jest.restoreAllMocks()
  })

  it('the play button is a round primary disc with a white icon', () => {
    renderPlayer()

    const disc = screen.getByRole('button', { name: 'Play' })
    const style = getComputedStyle(disc)
    expect(disc.dataset.testid).toBe('voice-play')
    expect(style.backgroundColor).toBe(BLUE)
    expect(style.color).toBe(ON_BLUE)
    expect(style.borderRadius).toBe('50%')
    expect(disc.querySelector('svg')).not.toBeNull()
  })

  it('the bars are blue where played and pale blue for the rest', () => {
    renderPlayer()
    // Nothing played yet: every bar is of the pale blue
    const rest = screen.getAllByTestId('voice-bar').map(colour)
    expect(new Set(rest).size).toBe(1)
    expect(rest[0]).toMatch(/primary/)
    expect(rest[0]).not.toBe(BLUE)

    // Half way: the arrow moves 5 s of 10 s
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Position' }), {
      key: 'ArrowRight'
    })

    expect(screen.getAllByTestId('voice-bar').map(colour)).toEqual([
      BLUE,
      BLUE,
      rest[0],
      rest[0]
    ])
  })

  it('reads the duration as 00:00 under the waveform, not beside the disc', () => {
    renderPlayer()

    const time = screen.getByTestId('voice-time')
    expect(time.textContent).toBe('00:10')
    const column = time.parentElement
    expect(column?.contains(screen.getByTestId('voice-waveform'))).toBe(true)
    expect(column?.contains(screen.getByTestId('voice-play'))).toBe(false)
  })

  describe('with a sound', () => {
    // jsdom plays nothing: a real element whose playback state is a plain object
    const RealAudio = window.Audio
    const all: HTMLAudioElement[] = []
    const fakeAudio = (src?: string): HTMLAudioElement => {
      const element = new RealAudio(src)
      const state = { paused: true, currentTime: 0, duration: Number.NaN }
      for (const key of Object.keys(state)) {
        Object.defineProperty(element, key, {
          get: () => state[key as keyof typeof state],
          set: (value: number) => {
            Object.assign(state, { [key]: value })
          },
          configurable: true
        })
      }
      element.play = () => {
        state.paused = false
        element.dispatchEvent(new Event('play'))
        return Promise.resolve()
      }
      element.pause = () => {
        state.paused = true
        element.dispatchEvent(new Event('pause'))
      }
      all.push(element)
      return element
    }
    const last = <T,>(list: T[]): T => {
      const item = list.at(-1)
      if (item === undefined) throw new Error('nothing yet')
      return item
    }
    const sound = (): HTMLAudioElement => last(all)
    const emit = (
      name: string,
      change: { currentTime?: number; duration?: number } = {}
    ): void => {
      Object.assign(sound(), change)
      act(() => {
        sound().dispatchEvent(new Event(name))
      })
    }
    const slider = (): HTMLElement =>
      screen.getByRole('slider', { name: 'Position' })
    const time = (): string | null =>
      screen.getByTestId('voice-time').textContent

    beforeEach(() => {
      all.length = 0
      jest.spyOn(window, 'Audio').mockImplementation(fakeAudio)
    })
    afterEach(() => {
      jest.restoreAllMocks()
    })

    it('plays on click, shows Pause, and tells the parent', () => {
      const onPlay = jest.fn()
      renderPlayer({ onPlay })

      fireEvent.click(screen.getByRole('button', { name: 'Play' }))

      expect(sound().paused).toBe(false)
      expect(onPlay).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy()
    })

    it('pauses on a second click and offers Play again', () => {
      const onPlay = jest.fn()
      renderPlayer({ onPlay })
      fireEvent.click(screen.getByRole('button', { name: 'Play' }))

      fireEvent.click(screen.getByRole('button', { name: 'Pause' }))

      expect(sound().paused).toBe(true)
      expect(onPlay).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy()
    })

    it('starting a second voice message pauses the first', () => {
      renderPlayer()
      const first = sound()
      renderPlayer()
      const [firstDisc] = screen.getAllByRole('button', { name: 'Play' })
      fireEvent.click(firstDisc ?? document.body)
      expect(first.paused).toBe(false)

      const [secondDisc] = screen.getAllByRole('button', { name: 'Play' })
      fireEvent.click(secondDisc ?? document.body)

      expect(first.paused).toBe(true)
    })

    it('shows the elapsed time while playing and fills the bars', () => {
      renderPlayer()
      fireEvent.click(screen.getByRole('button', { name: 'Play' }))

      emit('timeupdate', { currentTime: 5 })

      expect(time()).toBe('00:05')
      expect(slider().getAttribute('aria-valuenow')).toBe('5')
      expect(slider().getAttribute('aria-valuetext')).toBe('00:05 / 00:10')
    })

    it('keeps the elapsed time when paused part way', () => {
      renderPlayer()
      fireEvent.click(screen.getByRole('button', { name: 'Play' }))
      emit('timeupdate', { currentTime: 3 })
      fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
      expect(time()).toBe('00:03')
    })

    it('goes back to the full duration when it ends', () => {
      renderPlayer()
      fireEvent.click(screen.getByRole('button', { name: 'Play' }))
      emit('timeupdate', { currentTime: 9 })

      emit('ended')

      expect(time()).toBe('00:10')
      expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy()
    })

    it('takes the length of the sound when the sender gave none', () => {
      renderPlayer({ duration: 0 })
      expect(time()).toBe('00:00')

      emit('loadedmetadata', { duration: 42 })

      expect(time()).toBe('00:42')
    })

    it('ignores an infinite length (recorded by MediaRecorder)', () => {
      renderPlayer({ duration: 0 })
      emit('loadedmetadata', { duration: Infinity })
      expect(time()).toBe('00:00')
    })

    it('the sender length wins over the one of the file', () => {
      renderPlayer({ duration: 10_000 })
      emit('loadedmetadata', { duration: 99 })
      expect(time()).toBe('00:10')
    })

    it.each([
      ['ArrowRight', 5],
      ['ArrowUp', 5],
      ['End', 10],
      ['Home', 0]
    ])('%s moves the position to %i s', (key, seconds) => {
      renderPlayer()
      fireEvent.keyDown(slider(), { key: 'End' })
      fireEvent.keyDown(slider(), { key: 'Home' })

      fireEvent.keyDown(slider(), { key })

      expect(slider().getAttribute('aria-valuenow')).toBe(String(seconds))
      expect(sound().currentTime).toBe(seconds)
    })

    it.each(['ArrowLeft', 'ArrowDown'])('%s goes back 5 s', key => {
      renderPlayer()
      fireEvent.keyDown(slider(), { key: 'End' })

      fireEvent.keyDown(slider(), { key })

      expect(slider().getAttribute('aria-valuenow')).toBe('5')
    })

    it('never goes before the start nor past the end', () => {
      renderPlayer()
      fireEvent.keyDown(slider(), { key: 'ArrowLeft' })
      expect(slider().getAttribute('aria-valuenow')).toBe('0')

      fireEvent.keyDown(slider(), { key: 'End' })
      fireEvent.keyDown(slider(), { key: 'ArrowRight' })
      expect(slider().getAttribute('aria-valuenow')).toBe('10')
    })

    it('leaves other keys alone', () => {
      renderPlayer()
      const allowed = fireEvent.keyDown(slider(), { key: 'a' })
      expect(allowed).toBe(true)
      expect(slider().getAttribute('aria-valuenow')).toBe('0')
    })

    // Alt+↑/↓ move between rooms (Settings › Shortcuts), not in the message
    it.each([
      ['Alt+↓', { key: 'ArrowDown', altKey: true }],
      ['Alt+↑', { key: 'ArrowUp', altKey: true }],
      ['Ctrl+→', { key: 'ArrowRight', ctrlKey: true }],
      ['⌘+Home', { key: 'Home', metaKey: true }]
    ])('leaves %s to the page: the position stays', (_name, init) => {
      renderPlayer()
      fireEvent.keyDown(slider(), { key: 'ArrowRight' })

      const allowed = fireEvent.keyDown(slider(), init)

      expect(allowed).toBe(true)
      expect(slider().getAttribute('aria-valuenow')).toBe('5')
    })

    it('a click on the waveform seeks to that place', () => {
      renderPlayer()
      jest.spyOn(slider(), 'getBoundingClientRect').mockReturnValue({
        left: 100,
        width: 200
      } as DOMRect)

      fireEvent.click(slider(), { clientX: 200 })

      expect(slider().getAttribute('aria-valuenow')).toBe('5')
      expect(sound().currentTime).toBe(5)
    })

    it('a click on a waveform with no width does nothing', () => {
      renderPlayer()
      fireEvent.click(slider(), { clientX: 50 })
      expect(slider().getAttribute('aria-valuenow')).toBe('0')
    })

    it('stops the sound when the message leaves the screen', () => {
      const { unmount } = renderPlayerWithUnmount()
      fireEvent.click(screen.getByRole('button', { name: 'Play' }))

      unmount()

      expect(sound().paused).toBe(true)
    })

    it('shows no progress when the length is unknown', () => {
      renderPlayer({ duration: 0 })
      fireEvent.keyDown(slider(), { key: 'ArrowRight' })
      expect(slider().getAttribute('aria-valuenow')).toBe('0')
    })
  })

  it('the play button is disabled while the sound loads', () => {
    renderPlayer({ src: null })

    const disc = screen.getByRole('button', { name: 'Play' })
    expect((disc as HTMLButtonElement).disabled).toBe(true)
  })
})

// Need of 2026-12-03 (Emil audit, touch, D634): a tap on a touch screen
// leaves `:hover` on the button until the next tap elsewhere. The disc of the
// voice message must keep the colour it has at rest, as the send button does;
// with a mouse it still darkens under the pointer.
describe('VoicePlayer, the hover of the play button', () => {
  const backgroundOf = (state: ':hover' | null, on = PHONE): string | null =>
    valueOf(screen.getByTestId('voice-play'), 'background-color', {
      screen: on,
      state
    })

  it('keeps its colour at rest after a tap on a touch screen', () => {
    renderPlayer()

    expect(backgroundOf(':hover')).toBe(backgroundOf(null))
  })

  it('darkens under a mouse', () => {
    renderPlayer()

    expect(backgroundOf(':hover', DESKTOP)).not.toBe(
      backgroundOf(null, DESKTOP)
    )
  })
})

// Sentry 407: a voice message the browser cannot play. The disc goes back to
// « Play » and the caller is told; a play interrupted by a pause is silent.
describe('VoicePlayer when the browser cannot play the sound', () => {
  const playFailsWith = (name: string): void => {
    jest
      .spyOn(HTMLMediaElement.prototype, 'play')
      .mockImplementation(function (this: HTMLMediaElement) {
        this.dispatchEvent(new Event('play'))
        return Promise.reject(new DOMException('cannot play', name))
      })
  }
  beforeEach(() => {
    jest
      .spyOn(HTMLMediaElement.prototype, 'pause')
      .mockImplementation(() => undefined)
  })
  afterEach(() => {
    cleanup()
    jest.restoreAllMocks()
  })

  it('goes back to « Play » and says so', async () => {
    playFailsWith('NotSupportedError')
    const onPlayFailed = jest.fn()
    renderPlayer({ onPlayFailed })

    fireEvent.click(screen.getByRole('button', { name: 'Play' }))

    await waitFor(() => {
      expect(onPlayFailed).toHaveBeenCalledTimes(1)
    })
    expect(screen.getByRole('button', { name: 'Play' })).not.toBeNull()
  })

  it('says nothing when the play was interrupted by a pause', async () => {
    playFailsWith('AbortError')
    const onPlayFailed = jest.fn()
    renderPlayer({ onPlayFailed })

    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(onPlayFailed).not.toHaveBeenCalled()
  })
})
