/** @jest-environment jsdom */
// The voice message bubble as Clément designed it (2026-11-13): the play
// button is a round blue disc with a white icon, and a white X while the
// message is being sent (pressing it cancels the send); the bars are blue
// where played and pale blue for the rest; the duration reads « 00:00 »
// under the waveform. Props to provide: `isSending?`, `cancelLabel?`,
// `onCancel?`; test ids: `voice-play` (the disc), `voice-cancel` (the disc
// while sending), `voice-bar` (each bar), `voice-waveform`, `voice-time`.
import { fireEvent, screen } from '@testing-library/react'

import { BLUE, ON_BLUE } from '@/test/badge'
import { renderWithTheme } from '@/test/renderWithTheme'

import { VoicePlayer, type VoicePlayerProps } from './VoicePlayer'

const clock = (milliseconds: number): string => {
  const total = Math.round(milliseconds / 1000)
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

function renderPlayer(props: Partial<VoicePlayerProps> = {}): void {
  renderWithTheme(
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

const colour = (element: HTMLElement): string =>
  getComputedStyle(element).backgroundColor

describe('VoicePlayer', () => {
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

  it('shows a white X on the same disc while the message is being sent, and cancels on press', () => {
    const onCancel = jest.fn()
    renderPlayer({
      src: null,
      isSending: true,
      cancelLabel: 'Cancel sending',
      onCancel
    })

    const x = screen.getByRole('button', { name: 'Cancel sending' })
    const style = getComputedStyle(x)
    expect(x.dataset.testid).toBe('voice-cancel')
    expect(x.hasAttribute('disabled')).toBe(false)
    expect(style.backgroundColor).toBe(BLUE)
    expect(style.color).toBe(ON_BLUE)
    expect(style.borderRadius).toBe('50%')
    expect(screen.queryByRole('button', { name: 'Play' })).toBeNull()

    fireEvent.click(x)
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('shows play, no X, once the message is sent', () => {
    renderPlayer({ isSending: false, cancelLabel: 'Cancel sending' })

    expect(screen.getByRole('button', { name: 'Play' })).not.toBeNull()
    expect(screen.queryByTestId('voice-cancel')).toBeNull()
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
})
