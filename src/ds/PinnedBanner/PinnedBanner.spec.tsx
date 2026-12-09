/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { isolatesText } from '@/test/isolatesText'
import { renderWithTheme } from '@/test/renderWithTheme'

import { PinnedBanner } from './PinnedBanner'

// D632: the text of the pin is what a user wrote: Arabic reads right to
// left in its own box, and the title beside it stays on its side.
describe('PinnedBanner, user text', () => {
  it('reads the pinned text in Arabic from right to left', () => {
    const text = 'مرحبا بالجميع، الاجتماع عند الظهر'
    renderWithTheme(
      <PinnedBanner
        title="Pinned message"
        text={text}
        spokenText={text}
        count={1}
        index={0}
        lineKey="$a"
        onClick={() => undefined}
      />
    )

    expect(screen.getByText(text)).toBeTruthy()
    expect(isolatesText(text)).toBe(true)
  })

  // The ellipsis sits at the end of the block, whose direction decides it: an
  // Arabic text in a left-to-right block loses its beginning, not its end
  it('gives the box that cuts the text with an ellipsis the direction of the text', () => {
    const text = 'مرحبا بالجميع، الاجتماع عند الظهر'
    renderWithTheme(
      <PinnedBanner
        title="Pinned message"
        text={text}
        spokenText={text}
        count={1}
        index={0}
        lineKey="$a"
        onClick={() => undefined}
      />
    )

    let box: HTMLElement | null = screen.getByText(text)
    while (box && getComputedStyle(box).textOverflow !== 'ellipsis')
      box = box.parentElement

    expect(box).not.toBeNull()
    expect(box?.getAttribute('dir')).toBe('auto')
  })

  // An Arabic text is cut on its right side: aligned left it would sit on the
  // other side of its own ellipsis. The alignment follows the direction.
  it('aligns the text on the start of its own direction, not on the left', () => {
    const text = 'مرحبا بالجميع، الاجتماع عند الظهر'
    renderWithTheme(
      <PinnedBanner
        title="Pinned message"
        text={text}
        spokenText={text}
        count={1}
        index={0}
        lineKey="$a"
        onClick={() => undefined}
      />
    )

    // The alignment in force: the nearest one set, going up from the text
    let align = ''
    for (
      let box: HTMLElement | null = screen.getByText(text);
      box && !align;
      box = box.parentElement
    )
      align = getComputedStyle(box).textAlign
    expect(align).not.toBe('left')
    expect(['start', 'match-parent']).toContain(align)
  })
})
