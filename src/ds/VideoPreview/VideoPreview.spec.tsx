/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { VideoPreview } from './VideoPreview'

const isShown = (el: HTMLElement): boolean =>
  getComputedStyle(el).visibility !== 'hidden'

describe('VideoPreview', () => {
  it('keeps one <video> across the sizes, and a frame in the message while it is out', () => {
    renderWithTheme(
      <VideoPreview
        src="blob:clip"
        width={320}
        height={180}
        label="Video clip.mp4"
        durationLabel="0:13"
        labels={{
          compact: 'Compact',
          expand: 'Expand',
          fullscreen: 'Full screen',
          back: 'Back'
        }}
      />
    )
    const video = document.querySelector('video')
    const poster = screen.getByTestId('video-poster')
    expect(isShown(poster)).toBe(false)

    fireEvent.click(screen.getByTestId('video-compact'))
    expect(isShown(poster)).toBe(true)
    fireEvent.click(screen.getByTestId('video-expand'))
    fireEvent.click(screen.getByTestId('video-back'))
    fireEvent.click(screen.getByTestId('video-back'))

    expect(screen.getByTestId('video-box').dataset.size).toBe('inline')
    expect(document.querySelector('video')).toBe(video)
    expect(isShown(poster)).toBe(false)
  })
})
