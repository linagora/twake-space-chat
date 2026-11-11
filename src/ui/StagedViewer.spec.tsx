/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { setMiniVideo } from '@/ds/VideoPreview/MiniPlayer'
import { renderWithTheme } from '@/test/renderWithTheme'

import { StagedViewer } from './StagedViewer'
import { type StagedFile } from './outgoingFiles'

jest.mock('@/ds/VideoPreview/MiniPlayer', () => ({ setMiniVideo: jest.fn() }))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: { name?: string }) =>
      params?.name ? `${key} ${params.name}` : key
  })
}))

const onClose = jest.fn()

function item(file: File): StagedFile & { previewUrl: string } {
  return {
    id: 'a',
    file,
    previewUrl: 'blob:local',
    info: Promise.resolve({ dimensions: null, duration: null, thumbnail: null })
  }
}

beforeEach(() => {
  jest.clearAllMocks()
  window.matchMedia = jest.fn().mockReturnValue({
    matches: true,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn()
  })
})

describe('StagedViewer, a video moved to the corner player', () => {
  const CLIP = new File(['x'], 'clip.mp4', { type: 'video/mp4' })

  function compact(state: { time: number; paused: boolean }): void {
    renderWithTheme(<StagedViewer item={item(CLIP)} onClose={onClose} />)
    const video = screen.getByTestId('image-viewer').querySelector('video')
    if (!video) throw new Error('no video')
    video.currentTime = state.time
    Object.defineProperty(video, 'paused', { value: state.paused })
    fireEvent.click(
      screen.getByRole('button', { name: 'chat.videoPlayer.compact' })
    )
  }

  it('hands the local file to the corner player, widescreen, where it stopped, and closes the viewer', () => {
    compact({ time: 12.5, paused: false })

    expect(setMiniVideo).toHaveBeenCalledWith({
      src: 'blob:local',
      label: 'clip.mp4',
      ratio: 16 / 9,
      time: 12.5,
      playing: true,
      closeLabel: 'common.close'
    })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('keeps a paused video paused in the corner player', () => {
    compact({ time: 3, paused: true })

    expect(setMiniVideo).toHaveBeenCalledWith(
      expect.objectContaining({ time: 3, playing: false })
    )
  })

  it('offers no corner player for a picture', () => {
    renderWithTheme(
      <StagedViewer
        item={item(new File(['x'], 'photo.png', { type: 'image/png' }))}
        onClose={onClose}
      />
    )

    expect(
      screen.queryByRole('button', { name: 'chat.videoPlayer.compact' })
    ).toBeNull()
  })
})

describe('StagedViewer, download', () => {
  it('saves the local file under its own name', () => {
    const clicked: HTMLAnchorElement[] = []
    jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        clicked.push(this)
      })
    renderWithTheme(
      <StagedViewer
        item={item(new File(['x'], 'photo.png', { type: 'image/png' }))}
        onClose={onClose}
      />
    )

    fireEvent.click(
      screen.getByRole('button', { name: 'chat.download photo.png' })
    )

    expect(clicked).toHaveLength(1)
    expect(clicked[0]?.getAttribute('href')).toBe('blob:local')
    expect(clicked[0]?.download).toBe('photo.png')
  })
})
