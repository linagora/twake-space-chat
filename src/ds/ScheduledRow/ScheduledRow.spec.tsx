/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { isolatesText } from '@/test/isolatesText'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ScheduledRow } from './ScheduledRow'

const draw = (text: string): void => {
  renderWithTheme(
    <ScheduledRow text={text} time="14:30">
      <button type="button">Delete</button>
    </ScheduledRow>
  )
}

describe('ScheduledRow', () => {
  it('reads a message in Arabic from right to left (D632)', () => {
    const text = 'مرحبا بالجميع، الاجتماع عند الظهر'
    draw(text)

    expect(isolatesText(text)).toBe(true)
  })

  // The block aligns its lines on the side of its own direction: a dir on a
  // span inside it leaves an Arabic message hugging the left of the row
  it('gives the box of the message the direction of the text, not only a span inside it', () => {
    draw('مرحبا بالجميع، الاجتماع عند الظهر')

    expect(screen.getByTestId('scheduled-text').getAttribute('dir')).toBe(
      'auto'
    )
  })

  // Clément, 2026-12-03: a long scheduled message is shown whole, no limit
  // of lines: the user checks what will go out.
  it('shows a long message whole, with its line breaks and no limit of lines', () => {
    const text = Array.from(
      { length: 30 },
      (_, line) => `Line ${String(line + 1)}`
    ).join('\n')
    draw(text)

    const shown = screen.getByTestId('scheduled-text')
    expect(shown.textContent).toBe(text)
    const style = getComputedStyle(shown)
    expect(style.whiteSpace).toBe('pre-wrap')
    expect(style.getPropertyValue('-webkit-line-clamp')).toBe('')
    expect(style.overflow).not.toBe('hidden')
    expect(style.maxHeight).toBe('')
  })
})
