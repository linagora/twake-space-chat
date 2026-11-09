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

// Emil skills audit (break-ui, report E #8, #25), asked by Clément,
// 2026-11-09: a file shows its whole name, then its size; a long name is cut
// in its middle on screen, never in what it says (Dxxx).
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

    expect(button.textContent).toBe(`${LONG} · 4.2 MB`)
    expect(button.getAttribute('aria-label')).toBe(`${LONG} · 4.2 MB`)
  })

  it('shows the whole name alone when the size is not known', () => {
    const button = chip(LONG)

    expect(button.textContent).toBe(LONG)
    expect(button.getAttribute('aria-label')).toBe(LONG)
  })

  it('shows a short name whole, then its size', () => {
    const button = chip('a.pdf', '12 kB')

    expect(button.textContent).toBe('a.pdf · 12 kB')
  })

  it('never splits an emoji of the name in two', () => {
    // Emojis near the end, where the cut falls: cut by UTF-16 unit, one of
    // them would be parted in two (8 units from the end, today's cut)
    const name = 'Holiday 😀😀😀😀😀.webp'
    const button = chip(name, '1 MB')

    expect(button.textContent).toBe(`${name} · 1 MB`)
    // No lone half of a surrogate pair in any piece of the chip
    for (const node of Array.from(button.querySelectorAll('span')))
      expect(node.textContent).toBe(node.textContent.toWellFormed())
  })
})
