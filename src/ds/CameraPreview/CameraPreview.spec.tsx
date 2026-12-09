/** @jest-environment jsdom */
// Need of 2026-12-03 (Emil audit, touch, D634): a tap on a touch screen
// leaves `:hover` on a control until the next tap elsewhere. A round button
// over the camera keeps the look it has at rest after a tap (its pressed
// look, under the finger, stays); with a mouse it still lights under the
// pointer (white at 20 %, red darker when it is the danger one).
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'
import { DESKTOP, PHONE, valueOf } from '@/test/touchScreen'

import { CameraPreview, CameraPreviewButton } from './CameraPreview'

const backgroundOf = (state: ':hover' | null, on = PHONE): string | null =>
  valueOf(
    screen.getByRole('button', { name: 'Microphone' }),
    'background-color',
    {
      screen: on,
      state
    }
  )

describe.each([[false], [true]])(
  'CameraPreviewButton (isDanger %s)',
  isDanger => {
    beforeEach(() => {
      renderWithTheme(
        <CameraPreviewButton label="Microphone" isDanger={isDanger}>
          <span />
        </CameraPreviewButton>
      )
    })

    it('keeps its colour at rest after a tap on a touch screen', () => {
      expect(backgroundOf(':hover')).toBe(backgroundOf(null))
    })

    it('changes colour under a mouse', () => {
      expect(backgroundOf(':hover', DESKTOP)).not.toBe(
        backgroundOf(null, DESKTOP)
      )
    })
  }
)

// Need of 2026-12-08 (bug report): on a small screen the round buttons over
// the camera tile of the pre-call screen overlap. They keep the positions of a
// wide screen (microphone and camera at the bottom centre, the effects button
// at the bottom right) and shrink with the tile, never beyond today's sizes.
// jsdom lays nothing out: the spec reads the rules that encode that contract
// (the tile is a size container; sizes and edges are relative to its width,
// capped at 56 / 24 / 16 px).
describe('CameraPreview on a small screen', () => {
  const css = (element: Element, property: string): string | null =>
    valueOf(element, property, { screen: PHONE })?.replace(/\s+/g, '') ?? null

  beforeEach(() => {
    renderWithTheme(
      <CameraPreview
        attach={null}
        offLabel="Camera off"
        data-testid="tile"
        corner={
          <CameraPreviewButton label="Effects">
            <svg data-testid="corner-icon" />
          </CameraPreviewButton>
        }
      >
        <CameraPreviewButton label="Microphone">
          <svg data-testid="mic-icon" />
        </CameraPreviewButton>
        <CameraPreviewButton label="Camera">
          <svg />
        </CameraPreviewButton>
      </CameraPreview>
    )
  })

  const button = (name: string): HTMLElement =>
    screen.getByRole('button', { name })

  // The box that places the button over the tile (a direct child of it)
  const placing = (name: string): HTMLElement => {
    const tile = screen.getByTestId('tile')
    for (let at: HTMLElement | null = button(name); at; at = at.parentElement) {
      if (at.parentElement === tile) return at
    }
    throw new Error(`"${name}" is not inside the tile`)
  }

  it('lets the buttons be sized by the width of the tile', () => {
    expect(css(screen.getByTestId('tile'), 'container-type')).toBe(
      'inline-size'
    )
  })

  it.each(['Microphone', 'Camera', 'Effects'])(
    'scales the %s button with the tile, up to 56 px',
    name => {
      expect(css(button(name), 'width')).toBe('min(56px,14cqw)')
      expect(css(button(name), 'height')).toBe('min(56px,14cqw)')
    }
  )

  it('scales the icons with the tile, up to 24 px', () => {
    const svg = screen.getByTestId('mic-icon')
    expect(css(svg, 'width')).toBe('min(24px,6cqw)')
    expect(css(svg, 'height')).toBe('min(24px,6cqw)')
  })

  it('keeps the microphone and the camera at the bottom centre, their gap scaling with the tile', () => {
    const band = placing('Microphone')
    expect(css(band, 'gap')).toBe('min(16px,4cqw)')
    expect(css(band, 'bottom')).toBe('min(16px,4cqw)')
  })

  it('keeps the effects button at the bottom right, its edges scaling with the tile', () => {
    const corner = placing('Effects')
    expect(css(corner, 'bottom')).toBe('min(16px,4cqw)')
    expect(css(corner, 'right')).toBe('min(16px,4cqw)')
  })
})
