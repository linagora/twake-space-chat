/** @jest-environment jsdom */
import { act, fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { MiniPlayer } from './MiniPlayer'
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

    fireEvent.click(screen.getByTestId('video-expand'))
    expect(isShown(poster)).toBe(true)
    fireEvent.click(screen.getByTestId('video-back'))

    expect(screen.getByTestId('video-box').dataset.size).toBe('inline')
    expect(document.querySelector('video')).toBe(video)
    expect(isShown(poster)).toBe(false)
  })

  it('hands the video to the corner player, which outlives the message', () => {
    const { unmount } = renderWithTheme(
      <>
        <MiniPlayer />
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
      </>
    )
    fireEvent.click(screen.getByTestId('video-compact'))
    expect(screen.getByTestId('video-mini')).toBeTruthy()
    expect(screen.getByTestId('video-box').dataset.size).toBe('inline')
    unmount()
    renderWithTheme(<MiniPlayer />)
    expect(screen.getByTestId('video-mini')).toBeTruthy()
    fireEvent.click(screen.getByTestId('video-back'))
    expect(screen.queryByTestId('video-mini')).toBeNull()
  })

  it('shimmers until the first frame is there', () => {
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
    expect(screen.getByTestId('video-shimmer')).toBeTruthy()
    fireEvent.loadedData(screen.getByLabelText('Video clip.mp4'))
    expect(screen.queryByTestId('video-shimmer')).toBeNull()
  })

  it('never plays on its own: scrolling back into view does not start it, nor its sound', () => {
    let notify: (visible: boolean) => void = () => undefined
    const original = globalThis.IntersectionObserver
    class FakeObserver implements IntersectionObserver {
      readonly root = null
      readonly rootMargin = '0px'
      readonly scrollMargin = '0px'
      readonly thresholds = [0]
      constructor(callback: IntersectionObserverCallback) {
        notify = visible => {
          callback(
            [{ isIntersecting: visible } as IntersectionObserverEntry],
            this
          )
        }
      }
      observe(): void {
        // the test says when it is in view
      }
      unobserve(): void {
        // nothing observed for real
      }
      disconnect(): void {
        // nothing observed for real
      }
      takeRecords(): IntersectionObserverEntry[] {
        return []
      }
    }
    globalThis.IntersectionObserver = FakeObserver
    const play = jest
      .spyOn(HTMLMediaElement.prototype, 'play')
      .mockResolvedValue(undefined)
    const pause = jest
      .spyOn(HTMLMediaElement.prototype, 'pause')
      .mockImplementation(() => undefined)
    try {
      renderWithTheme(
        <VideoPreview
          src="blob:clip"
          width={320}
          height={180}
          label="Song.mp4"
          durationLabel="4:45"
          labels={{
            compact: 'Compact',
            expand: 'Expand',
            fullscreen: 'Full screen',
            back: 'Back'
          }}
        />
      )
      act(() => {
        notify(true)
        notify(false)
        notify(true)
      })
      expect(play).not.toHaveBeenCalled()
      expect(pause).toHaveBeenCalledTimes(1)
      const video = document.querySelector('video')
      expect(video?.autoplay).toBe(false)
      expect(video?.loop).toBe(false)
    } finally {
      play.mockRestore()
      pause.mockRestore()
      globalThis.IntersectionObserver = original
    }
  })
})
