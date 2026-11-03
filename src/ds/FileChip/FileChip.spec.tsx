/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { FileChip } from './FileChip'

const renderChip = (isBelowText: boolean, onClick = jest.fn()): HTMLElement => {
  renderWithTheme(
    <FileChip
      icon={<span />}
      label="report.zip · 12 kB"
      action="Download report.zip"
      isBelowText={isBelowText}
      onClick={onClick}
    />
  )
  return screen.getByRole('button', { name: /report\.zip · 12 kB/ })
}

describe('FileChip', () => {
  it('keeps its distance from the words above it', () => {
    expect(getComputedStyle(renderChip(true)).marginTop).not.toBe('0px')
  })

  it('adds nothing to the margin of the bubble without words', () => {
    expect(getComputedStyle(renderChip(false)).marginTop).toBe('0px')
  })

  it('does what it says on a press', () => {
    const onClick = jest.fn()
    fireEvent.click(renderChip(true, onClick))

    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
