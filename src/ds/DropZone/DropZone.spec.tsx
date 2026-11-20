/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { DropZone } from './DropZone'

const file = new File(['x'], 'shot.png', { type: 'image/png' })
const files = { types: ['Files'], files: [file] }

// no jest-dom here: the veil is told by its computed visibility
const veilShown = (): boolean =>
  getComputedStyle(screen.getByTestId('drop-overlay')).visibility === 'visible'
const zone = (): HTMLElement => screen.getByTestId('drop-zone')

const renderZone = (
  onDrop: (files: File[]) => void,
  disabled?: boolean
): void => {
  renderWithTheme(
    <DropZone label="Drop to send" onDrop={onDrop} disabled={disabled}>
      <p>pane</p>
    </DropZone>
  )
}

describe('DropZone', () => {
  it('shows its veil while files are dragged over, and hands a drop to onDrop', () => {
    const onDrop = jest.fn()
    renderZone(onDrop)

    fireEvent.dragEnter(zone(), { dataTransfer: files })
    expect(veilShown()).toBe(true)
    fireEvent.drop(zone(), { dataTransfer: files })

    expect(onDrop).toHaveBeenCalledWith([file])
    expect(veilShown()).toBe(false)
  })

  it('disabled: files dragged over show no veil', () => {
    renderZone(jest.fn(), true)

    fireEvent.dragEnter(zone(), { dataTransfer: files })
    fireEvent.dragOver(zone(), { dataTransfer: files })

    expect(veilShown()).toBe(false)
  })

  it('disabled: a drop sends nothing and leaves the browser default alone', () => {
    const onDrop = jest.fn()
    renderZone(onDrop, true)

    const notPrevented = fireEvent.drop(zone(), { dataTransfer: files })
    const overNotPrevented = fireEvent.dragOver(zone(), {
      dataTransfer: files
    })

    expect(onDrop).not.toHaveBeenCalled()
    expect(notPrevented).toBe(true)
    expect(overNotPrevented).toBe(true)
  })

  it('enabling it again brings the veil back', () => {
    const onDrop = jest.fn()
    const { rerender } = renderWithTheme(
      <DropZone label="Drop to send" onDrop={onDrop} disabled>
        <p>pane</p>
      </DropZone>
    )
    rerender(
      themed(
        <DropZone label="Drop to send" onDrop={onDrop} disabled={false}>
          <p>pane</p>
        </DropZone>
      )
    )

    fireEvent.dragEnter(zone(), { dataTransfer: files })
    expect(veilShown()).toBe(true)
  })

  describe('nested elements', () => {
    const child = (): HTMLElement => screen.getByText('pane')

    it('keeps the veil while the file moves from the pane onto a child, closes it when it leaves both', () => {
      renderZone(jest.fn())

      fireEvent.dragEnter(zone(), { dataTransfer: files })
      fireEvent.dragEnter(child(), { dataTransfer: files })
      fireEvent.dragLeave(child(), { dataTransfer: files })
      expect(veilShown()).toBe(true)

      fireEvent.dragLeave(zone(), { dataTransfer: files })
      expect(veilShown()).toBe(false)
    })

    it('a drop after nested enters starts the count afresh: one enter and one leave close the veil', () => {
      renderZone(jest.fn())

      fireEvent.dragEnter(zone(), { dataTransfer: files })
      fireEvent.dragEnter(child(), { dataTransfer: files })
      fireEvent.drop(child(), { dataTransfer: files })
      expect(veilShown()).toBe(false)

      fireEvent.dragEnter(zone(), { dataTransfer: files })
      expect(veilShown()).toBe(true)
      fireEvent.dragLeave(zone(), { dataTransfer: files })
      expect(veilShown()).toBe(false)
    })

    it('extra leaves never push the count below zero', () => {
      renderZone(jest.fn())

      fireEvent.dragLeave(zone(), { dataTransfer: files })
      fireEvent.dragEnter(zone(), { dataTransfer: files })
      expect(veilShown()).toBe(true)
      fireEvent.dragLeave(zone(), { dataTransfer: files })
      expect(veilShown()).toBe(false)
    })
  })

  describe('data that is not files', () => {
    const text = { types: ['text/plain'], files: [] }

    it('dragging text shows no veil and a drop of it sends nothing', () => {
      const onDrop = jest.fn()
      renderZone(onDrop)

      fireEvent.dragEnter(zone(), { dataTransfer: text })
      expect(veilShown()).toBe(false)
      const notPrevented = fireEvent.drop(zone(), { dataTransfer: text })

      expect(onDrop).not.toHaveBeenCalled()
      expect(notPrevented).toBe(true)
    })

    it('text leaving does not close the veil of files being dragged', () => {
      renderZone(jest.fn())

      fireEvent.dragEnter(zone(), { dataTransfer: files })
      fireEvent.dragLeave(zone(), { dataTransfer: text })

      expect(veilShown()).toBe(true)
    })
  })
})
