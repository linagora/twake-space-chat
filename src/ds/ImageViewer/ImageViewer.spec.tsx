/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { ImageViewer, type ImageViewerProps } from './ImageViewer'

const base = {
  src: 'blob:one',
  alt: 'one',
  title: 'one.png',
  downloadLabel: 'Download',
  closeLabel: 'Close',
  loadingLabel: 'Loading…',
  onDownload: jest.fn(),
  onClose: jest.fn()
}

function steps(
  onPrevious: jest.Mock | null,
  onNext: jest.Mock | null
): NonNullable<ImageViewerProps['steps']> {
  return {
    previousLabel: 'Previous image',
    nextLabel: 'Next image',
    positionLabel: '2 of 3',
    onPrevious,
    onNext
  }
}

function video(
  overrides: Partial<NonNullable<ImageViewerProps['video']>> = {}
): NonNullable<ImageViewerProps['video']> {
  return {
    unplayableLabel: null,
    poster: null,
    compactLabel: 'Compact',
    onError: jest.fn(),
    onCompact: jest.fn(),
    ...overrides
  }
}

function loader(): HTMLElement | null {
  return screen.queryByRole('progressbar', { name: 'Loading…' })
}

/** The dialog renders in a portal: the still is looked up in the document. */
function stillOf(poster: string): Element | null {
  return document.querySelector(`img[src="${poster}"]`)
}

describe('ImageViewer', () => {
  it('has no arrows for a single image', () => {
    renderWithTheme(<ImageViewer {...base} />)
    expect(screen.queryByLabelText('Next image')).toBeNull()
  })

  it('steps with the arrows and the keys, and disables an end', () => {
    const onPrevious = jest.fn()
    renderWithTheme(<ImageViewer {...base} steps={steps(onPrevious, null)} />)
    expect(screen.getByText('2 of 3')).toBeTruthy()
    expect(screen.getByLabelText('Next image')).toHaveProperty(
      'ariaDisabled',
      'true'
    )
    fireEvent.click(screen.getByLabelText('Previous image'))
    expect(onPrevious).toHaveBeenLastCalledWith('pointer')
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' })
    expect(onPrevious).toHaveBeenLastCalledWith('keyboard')
  })

  it('goes forward on the right key', () => {
    const onNext = jest.fn()
    renderWithTheme(<ImageViewer {...base} steps={steps(null, onNext)} />)
    fireEvent.keyDown(document.body, { key: 'ArrowRight' })
    expect(onNext).toHaveBeenCalledWith('keyboard')
  })

  it('says an image still downloading loads', () => {
    renderWithTheme(<ImageViewer {...base} src={undefined} />)
    expect(loader()).not.toBeNull()
  })

  it('says a PDF still downloading loads', () => {
    renderWithTheme(<ImageViewer {...base} src={undefined} isDocument />)
    expect(loader()).not.toBeNull()
  })

  it('shows no loader once the image is there', () => {
    renderWithTheme(<ImageViewer {...base} />)
    expect(loader()).toBeNull()
  })

  it('says a video still downloading loads', () => {
    renderWithTheme(<ImageViewer {...base} src={undefined} video={video()} />)
    expect(loader()).not.toBeNull()
  })

  it('shows the still of a video still downloading, under the loader', () => {
    renderWithTheme(
      <ImageViewer
        {...base}
        src={undefined}
        video={video({ poster: 'blob:still' })}
      />
    )
    expect(stillOf('blob:still')).not.toBeNull()
    expect(loader()).not.toBeNull()
  })

  it('gives the video its still before its first frame', () => {
    renderWithTheme(
      <ImageViewer {...base} video={video({ poster: 'blob:still' })} />
    )
    expect(screen.getByLabelText('one').getAttribute('poster')).toBe(
      'blob:still'
    )
  })

  it('says a video loads until its first frame is there', () => {
    renderWithTheme(<ImageViewer {...base} video={video()} />)
    expect(loader()).not.toBeNull()
    fireEvent.loadedData(screen.getByLabelText('one'))
    expect(loader()).toBeNull()
  })

  it('says why a video cannot play, without a loader', () => {
    renderWithTheme(
      <ImageViewer
        {...base}
        src={null}
        video={video({ unplayableLabel: 'This video cannot play here' })}
      />
    )
    expect(screen.getByText('This video cannot play here')).toBeTruthy()
    expect(loader()).toBeNull()
  })

  it('shows no endless loader for an image that failed to download', () => {
    renderWithTheme(<ImageViewer {...base} src={null} />)
    expect(loader()).toBeNull()
  })

  it('shows no endless loader for a PDF that failed to download', () => {
    renderWithTheme(<ImageViewer {...base} src={null} isDocument />)
    expect(loader()).toBeNull()
  })

  it('shows a downloaded PDF in its frame, without a loader', () => {
    renderWithTheme(<ImageViewer {...base} src="blob:doc" isDocument />)
    expect(screen.getByTestId('pdf-viewer-frame')).toBeTruthy()
    expect(loader()).toBeNull()
  })

  it('says the next video loads after stepping past a played one', () => {
    const { rerender } = renderWithTheme(
      <ImageViewer {...base} video={video()} />
    )
    fireEvent.loadedData(screen.getByLabelText('one'))
    expect(loader()).toBeNull()
    rerender(
      themed(<ImageViewer {...base} src="blob:two" alt="two" video={video()} />)
    )
    expect(screen.getByLabelText('two')).toBeTruthy()
    expect(loader()).not.toBeNull()
  })
  describe('an image the browser cannot draw (#1164)', () => {
    const NOTICE = "This image couldn't be displayed here. Download it to view"

    it('says so instead of a broken picture, and keeps the Download button', () => {
      renderWithTheme(<ImageViewer {...base} failedLabel={NOTICE} />)

      fireEvent.error(screen.getByRole('img', { name: 'one' }))

      expect(screen.getByText(NOTICE)).toBeTruthy()
      expect(screen.queryByRole('img', { name: 'one' })).toBeNull()
      expect(document.querySelector('img[src]')).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Download' }))
      expect(base.onDownload).toHaveBeenCalled()
    })

    it('shows no notice while the image displays', () => {
      renderWithTheme(<ImageViewer {...base} failedLabel={NOTICE} />)

      expect(screen.queryByText(NOTICE)).toBeNull()
      expect(screen.getByRole('img', { name: 'one' })).toBeTruthy()
    })
  })

  describe('a click on the blank area around the media', () => {
    it('closes the viewer of an image', () => {
      const onClose = jest.fn()
      renderWithTheme(<ImageViewer {...base} onClose={onClose} />)
      fireEvent.click(screen.getByTestId('image-viewer-backdrop'))
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('closes the viewer of a video', () => {
      const onClose = jest.fn()
      renderWithTheme(
        <ImageViewer {...base} onClose={onClose} video={video()} />
      )
      fireEvent.click(screen.getByTestId('image-viewer-backdrop'))
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('closes the viewer of a PDF', () => {
      const onClose = jest.fn()
      renderWithTheme(
        <ImageViewer {...base} src="blob:doc" isDocument onClose={onClose} />
      )
      fireEvent.click(screen.getByTestId('image-viewer-backdrop'))
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('does not close it when the image is clicked', () => {
      const onClose = jest.fn()
      renderWithTheme(<ImageViewer {...base} onClose={onClose} />)
      fireEvent.click(screen.getByRole('img', { name: 'one' }))
      expect(onClose).not.toHaveBeenCalled()
    })

    it('does not close it when the video is clicked', () => {
      const onClose = jest.fn()
      renderWithTheme(
        <ImageViewer {...base} onClose={onClose} video={video()} />
      )
      fireEvent.click(screen.getByLabelText('one'))
      expect(onClose).not.toHaveBeenCalled()
    })

    it('does not close it when the PDF frame is clicked', () => {
      const onClose = jest.fn()
      renderWithTheme(
        <ImageViewer {...base} src="blob:doc" isDocument onClose={onClose} />
      )
      fireEvent.click(screen.getByTestId('pdf-viewer-frame'))
      expect(onClose).not.toHaveBeenCalled()
    })

    it('does not close it when a step or the download button is clicked', () => {
      const onClose = jest.fn()
      const onDownload = jest.fn()
      renderWithTheme(
        <ImageViewer
          {...base}
          onClose={onClose}
          onDownload={onDownload}
          steps={steps(jest.fn(), jest.fn())}
        />
      )
      fireEvent.click(screen.getByLabelText('Previous image'))
      fireEvent.click(screen.getByLabelText('Next image'))
      fireEvent.click(screen.getByLabelText('Download'))
      expect(onDownload).toHaveBeenCalledTimes(1)
      expect(onClose).not.toHaveBeenCalled()
    })
  })
})
