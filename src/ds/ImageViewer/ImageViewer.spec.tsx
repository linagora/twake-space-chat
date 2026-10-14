/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { ImageViewer, type ImageViewerProps } from './ImageViewer'

const base = {
  src: 'blob:one',
  alt: 'one',
  title: 'one.png',
  downloadLabel: 'Download',
  closeLabel: 'Close',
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
})
