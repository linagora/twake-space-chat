/** @jest-environment jsdom */
// The tile of a video message: its still, its duration and a play button;
// it never plays here, a press opens the viewer (Clément, 2026-11-06).
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { VideoPreview } from './VideoPreview'

function renderTile(onOpen = jest.fn()): jest.Mock {
  renderWithTheme(
    <VideoPreview
      poster="blob:still"
      width={320}
      height={180}
      durationLabel="0:13"
      playLabel="Play clip.mp4"
      onOpen={onOpen}
    />
  )
  return onOpen
}

it('shows its still, the duration and a play button, with no <video>', () => {
  const onOpen = renderTile()

  expect(screen.getByTestId('video-still').getAttribute('src')).toBe(
    'blob:still'
  )
  expect(screen.getByTestId('video-duration').textContent).toBe('0:13')
  expect(screen.getByRole('button', { name: 'Play clip.mp4' })).toBeTruthy()
  expect(document.querySelector('video')).toBeNull()
  expect(onOpen).not.toHaveBeenCalled()
})

it('opens the viewer once at a press on the play button', () => {
  const onOpen = renderTile()

  fireEvent.click(screen.getByRole('button', { name: 'Play clip.mp4' }))

  expect(onOpen).toHaveBeenCalledTimes(1)
})

it('opens the viewer once at a press on the still', () => {
  const onOpen = renderTile()

  fireEvent.click(screen.getByTestId('video-still'))

  expect(onOpen).toHaveBeenCalledTimes(1)
})
