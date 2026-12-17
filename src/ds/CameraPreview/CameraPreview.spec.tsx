/** @jest-environment jsdom */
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
