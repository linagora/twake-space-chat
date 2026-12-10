/** @jest-environment jsdom */
// Need of 2026-12-03 (Emil audit, notch): the corner player sits 16 px from
// the right and 96 px from the bottom of the page, which is drawn under the
// notch and the home bar (`viewport-fit=cover`, D634): in landscape its right
// edge went under the notch. It keeps clear of the insets it is placed against.
import { act, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'
import { keepsClearOf } from '@/test/touchScreen'

import { MiniPlayer, setMiniVideo } from './MiniPlayer'

afterEach(() => {
  act(() => {
    setMiniVideo(null)
  })
})

function renderPlayer(): HTMLElement {
  renderWithTheme(<MiniPlayer />)
  act(() => {
    setMiniVideo({
      src: 'blob:clip',
      label: 'Clip',
      ratio: 16 / 9,
      time: 0,
      playing: false,
      closeLabel: 'Close player'
    })
  })
  return screen.getByTestId('video-mini')
}

describe('MiniPlayer, the notch', () => {
  it.each(['right', 'bottom'] as const)('keeps clear of the %s inset', side => {
    expect(keepsClearOf(renderPlayer(), side)).toBe(true)
  })
})
