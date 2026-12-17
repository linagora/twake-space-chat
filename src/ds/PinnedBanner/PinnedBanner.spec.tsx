/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { isolatesText } from '@/test/isolatesText'
import { renderWithTheme } from '@/test/renderWithTheme'

import { PinnedBanner } from './PinnedBanner'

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
