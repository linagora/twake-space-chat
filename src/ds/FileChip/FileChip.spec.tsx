/** @jest-environment jsdom */
import { screen, within } from '@testing-library/react'

import { exposedText, isHiddenFromReaders } from '@/test/exposedText'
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
})

// Emil skills audit (break-ui, report E #8, #25), asked by Clément,
// 2026-11-09: a file shows its whole name, then its size; a long name is cut
// in its middle on screen, never in what it says (D632).
describe('FileChip, its name and its size', () => {
  const LONG = 'IMG_20250914_183022_HDR_portrait_edited_final_v12.HEIC'

  const chip = (label: string, size?: string): HTMLElement => {
    renderWithTheme(
      <FileChip
        icon={<span />}
        label={label}
        size={size}
        action={`Download ${label}`}
        isBelowText={false}
        onClick={jest.fn()}
      />
    )
    return screen.getByRole('button', { name: new RegExp(label.slice(0, 8)) })
  }

  it('shows the size after the whole name', () => {
    const button = chip(LONG, '4.2 MB')

    expect(exposedText(button)).toBe(`${LONG} · 4.2 MB`)
    expect(button.getAttribute('aria-label')).toBe(`${LONG} · 4.2 MB`)
  })

  it('shows the whole name alone when the size is not known', () => {
    const button = chip(LONG)

    expect(exposedText(button)).toBe(LONG)
    expect(button.getAttribute('aria-label')).toBe(LONG)
  })

  it('shows a short name whole, then its size', () => {
    const button = chip('a.pdf', '12 kB')

    expect(exposedText(button)).toBe('a.pdf · 12 kB')
  })

  it('keeps the last 8 characters of a 13-character name in a part that never shrinks', () => {
    // D632: whatever its length; a name this short must not lose its extension
    const button = chip('IMG_0042.HEIC', '4.2 MB')

    const end = within(button).getByText(/^042\.HEIC/)
    expect(end.textContent).toBe('042.HEIC · 4.2 MB')
    expect(getComputedStyle(end).flexShrink).toBe('0')
    expect(exposedText(button)).toBe('IMG_0042.HEIC · 4.2 MB')
  })

  it('hides the pieces drawn from assistive technology, the whole name being read once', () => {
    const button = chip(LONG, '4.2 MB')

    expect(
      isHiddenFromReaders(within(button).getByText(LONG.slice(0, -8)))
    ).toBe(true)
    expect(
      isHiddenFromReaders(within(button).getByText(`${LONG} · 4.2 MB`))
    ).toBe(false)
  })

  it('never splits an emoji of the name in two', () => {
    // Emojis near the end, where the cut falls: cut by UTF-16 unit, one of
    // them would be parted in two (8 units from the end, today's cut)
    const name = 'Holiday 😀😀😀😀😀.webp'
    const button = chip(name, '1 MB')

    expect(exposedText(button)).toBe(`${name} · 1 MB`)
    // No lone half of a surrogate pair in any piece of the chip
    for (const node of Array.from(button.querySelectorAll('span')))
      expect(node.textContent).toBe(node.textContent.toWellFormed())
  })
})
