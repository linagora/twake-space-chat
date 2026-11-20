/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { MiddleCut } from './MiddleCut'

// D632: one line, cut in its middle, the end always whole. FileChip (the end
// of a file name and its size) and CallStage (the status after a name) depend
// on it: the two lines of a Matrix id in the members (issue #1205) are a rule
// of that list alone and must leave this one as it is.
describe('MiddleCut', () => {
  const draw = (): { start: HTMLElement; end: HTMLElement } => {
    renderWithTheme(
      <MiddleCut start="IMG_2025_holidays" end="_v12.HEIC · 4.2 MB" />
    )
    return {
      start: screen.getByText('IMG_2025_holidays'),
      end: screen.getByText('_v12.HEIC · 4.2 MB')
    }
  }

  it('gives way at its start, under an ellipsis', () => {
    const start = getComputedStyle(draw().start)

    expect(start.minWidth).toBe('0')
    expect(start.overflow).toBe('hidden')
    expect(start.textOverflow).toBe('ellipsis')
    expect(start.whiteSpace).toBe('nowrap')
  })

  it('keeps its end whole: it never shrinks, nor is cut', () => {
    const end = getComputedStyle(draw().end)

    expect(end.flexShrink).toBe('0')
    expect(end.textOverflow).not.toBe('ellipsis')
    expect(end.overflow).not.toBe('hidden')
  })

  it('stays on one line: the end never goes under the start', () => {
    const { start, end } = draw()
    const line = start.parentElement
    if (!line) throw new Error('no line')

    expect(end.parentElement).toBe(line)
    expect(getComputedStyle(line).flexWrap).not.toBe('wrap')
  })

  it('keeps the whole text in the page', () => {
    const { start } = draw()

    expect(start.parentElement?.textContent).toBe(
      'IMG_2025_holidays_v12.HEIC · 4.2 MB'
    )
  })
})
