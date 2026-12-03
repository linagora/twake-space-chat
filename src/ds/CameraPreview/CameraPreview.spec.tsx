/** @jest-environment jsdom */
// Need of 2026-12-03 (Emil audit, touch, D634): a tap on a touch screen
// leaves `:hover` on a control until the next tap elsewhere. A round button
// over the camera keeps the look it has at rest after a tap (its pressed
// look, under the finger, stays); with a mouse it still lights under the
// pointer (white at 20 %, red darker when it is the danger one).
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'
import { DESKTOP, PHONE, valueOf } from '@/test/touchScreen'

import { CameraPreviewButton } from './CameraPreview'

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
