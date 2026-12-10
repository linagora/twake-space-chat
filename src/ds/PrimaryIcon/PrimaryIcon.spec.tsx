/** @jest-environment jsdom */
import { CalendarToday, Icon } from '@linagora/twake-icons'

import { renderWithTheme } from '@/test/renderWithTheme'

import { PrimaryIcon } from './PrimaryIcon'

/*
 * « Create a meeting » of the « AI » submenu showed a filled blue square: the
 * icon draws a transparent box (`fill="none"`) under its glyph, and the fill
 * of the primary colour painted it.
 */
describe('PrimaryIcon', () => {
  it('leaves the transparent box of an icon unfilled, and fills its glyph', () => {
    const { container } = renderWithTheme(
      <PrimaryIcon>
        <Icon icon={CalendarToday} />
      </PrimaryIcon>
    )

    const paths = [...container.querySelectorAll('svg path')]
    const box = paths.find(path => path.getAttribute('fill') === 'none')
    const glyphs = paths.filter(path => path !== box)

    if (!box) throw new Error('the empty box path is missing')
    expect(getComputedStyle(box).fill).toBe('none')
    expect(glyphs.length).toBeGreaterThan(0)
    for (const glyph of glyphs) {
      expect(getComputedStyle(glyph).fill.toLowerCase()).toBe('currentcolor')
    }
  })
})
