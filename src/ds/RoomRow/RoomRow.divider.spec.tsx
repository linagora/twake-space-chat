/** @jest-environment jsdom */
// Clément, 2026-11-19 (normal view; the dense view keeps no line): « le séparateur entre deux salons ne va pas de bord à
// bord : il commence à l'alignement du début du texte du nom (juste après
// l'avatar) et finit à la fin de l'heure », vue normale et vue dense.
import { cleanup, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { px } from '@/test/cssPx'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomRow, type RoomRowProps } from './RoomRow'

const GAP = 8 // the gap between the avatar and the text
const AVATAR = 48
// The row sits 8 px in from both edges of the list; its button pads 16
const INSET = 8
const PADDING_LEFT = INSET + 16
const PADDING_RIGHT = INSET + 16

const rowOf = (props: Partial<RoomRowProps> = {}): ReactElement => (
  <ul>
    <li>previous room</li>
    <RoomRow
      name="Design team"
      unreadCount={0}
      hasMention={false}
      isSelected={false}
      onOpen={() => undefined}
      unreadLabel="3 unread messages"
      {...props}
    />
  </ul>
)

/** The rules of the page that draw a top border on the item (or inside it). */
const dividerRules = (item: HTMLElement): CSSStyleRule[] => {
  const classes = [...item.classList]
  const rules: CSSStyleRule[] = []
  for (const sheet of [...document.styleSheets]) {
    for (const rule of [...sheet.cssRules]) {
      if (
        rule instanceof CSSStyleRule &&
        rule.style.getPropertyValue('border-top') !== '' &&
        classes.some(c => rule.selectorText.includes(`.${c}`))
      )
        rules.push(rule)
    }
  }
  return rules
}

/** Where the line starts and ends, from the left and right edge of the row. */
const lineMargins = (): { left: number; right: number } | undefined => {
  const item = screen.getByTestId('room-avatar').closest('li')
  if (!item) throw new Error('the row is no list item')
  const rule = dividerRules(item)[0]
  if (!rule) return undefined
  return {
    left: px(rule.style.getPropertyValue('left') || '0'),
    right: px(rule.style.getPropertyValue('right') || '0')
  }
}

afterEach(cleanup)

describe('the line between two rooms', () => {
  it('does not run from edge to edge of the row', () => {
    renderWithTheme(rowOf())
    const margins = lineMargins()
    expect(margins).toBeDefined()
    expect(margins?.left).toBeGreaterThan(PADDING_LEFT)
    expect(margins?.right).toBeGreaterThanOrEqual(PADDING_RIGHT)
  })

  it('starts where the name starts, just after the avatar', () => {
    renderWithTheme(rowOf())
    expect(lineMargins()?.left).toBe(PADDING_LEFT + AVATAR + GAP)
  })

  it('ends where the time ends, on the right margin of the content', () => {
    renderWithTheme(rowOf())
    expect(lineMargins()?.right).toBe(PADDING_RIGHT)
  })

  it('is drawn in no way in the dense view (Figma)', () => {
    renderWithTheme(rowOf({ isDense: true }))
    expect(lineMargins()).toBeUndefined()
  })
})
