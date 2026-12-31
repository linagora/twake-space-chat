/** @jest-environment jsdom */
import { act, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'
import { keepsClearOf } from '@/test/touchScreen'

import { MiniPlayer } from './MiniPlayer'
import { setMiniVideo } from './miniVideo'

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
