/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { exposedText, isHiddenFromReaders } from '@/test/exposedText'
import { renderWithTheme } from '@/test/renderWithTheme'

import { FileNameCut, MiddleCut } from './MiddleCut'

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

// Measured in Chromium: the two spans are flex items, so made blocks. A
// button around them was named « n otes.txt » and its innerText, read by the
// e2e runner, was « n\notes.txt ». jsdom makes no block of a flex item, so
// what a person gets is judged here by the DOM: the whole name, and the size
// after it, is one text in one element open to assistive technology, and the
// two drawn pieces are hidden from it.
describe('FileNameCut, read whole', () => {
  const NAME = 'IMG_0042.HEIC'
  const SIZE = ' · 4.2 MB'

  const draw = (): HTMLElement => {
    renderWithTheme(
      <button type="button">
        <FileNameCut name={NAME} after={SIZE} />
      </button>
    )
    return screen.getByRole('button')
  }

  it('gives the name and its size as one text in one element open to assistive technology', () => {
    draw()

    const whole = screen.getByText(`${NAME}${SIZE}`)
    expect(isHiddenFromReaders(whole)).toBe(false)
  })

  it('names the button around it by the whole name and size, nothing else', () => {
    const button = draw()

    expect(exposedText(button)).toBe(`${NAME}${SIZE}`)
    expect(screen.getByRole('button', { name: `${NAME}${SIZE}` })).toBe(button)
  })

  it('hides the two drawn pieces from assistive technology', () => {
    draw()

    expect(isHiddenFromReaders(screen.getByText('IMG_0'))).toBe(true)
    expect(isHiddenFromReaders(screen.getByText(`042.HEIC${SIZE}`))).toBe(true)
  })

  it('keeps the last 8 characters, and the size, in a part that never shrinks', () => {
    draw()

    const end = screen.getByText(`042.HEIC${SIZE}`)
    expect(getComputedStyle(end).flexShrink).toBe('0')
  })

  it('reads a name alone, without size, whole as well', () => {
    renderWithTheme(
      <button type="button">
        <FileNameCut name="quarterly-report-final-2025.pdf" />
      </button>
    )

    const button = screen.getByRole('button')
    expect(exposedText(button)).toBe('quarterly-report-final-2025.pdf')
    expect(
      isHiddenFromReaders(screen.getByText('quarterly-report-final-2025.pdf'))
    ).toBe(false)
  })
})
