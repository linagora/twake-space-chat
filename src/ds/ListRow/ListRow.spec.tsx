/** @jest-environment jsdom */
// Clément, 2026-11-26: « Les hover dans activity et contact doivent avoir le
// même hover et border radius que dans chat list. »
import { cleanup, screen } from '@testing-library/react'

import { ListItem } from '@linagora/twake-mui'

import { RoomRow } from '@/ds/RoomRow/RoomRow'
import { px } from '@/test/cssPx'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ListRowButton, ListRows } from './ListRow'

const CORNERS = ['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight'] as const

/** The four corner radii of the button of that name, in px (unset is 0). */
const corners = (name: string): number[] => {
  const style = getComputedStyle(screen.getByRole('button', { name }))
  return CORNERS.map(corner => px(style[`border${corner}Radius`]) || 0)
}

/** A row of the room list and a row of Contacts or Activity, side by side. */
const renderBoth = (isSelected: boolean): void => {
  renderWithTheme(
    <>
      <ul>
        <RoomRow
          name="Design team"
          unreadCount={0}
          hasMention={false}
          isSelected={isSelected}
          onOpen={() => undefined}
          unreadLabel="3 unread messages"
        />
      </ul>
      <ListRows>
        <ListItem disablePadding>
          <ListRowButton selected={isSelected}>Alice Martin</ListRowButton>
        </ListItem>
      </ListRows>
    </>
  )
}

afterEach(cleanup)

describe('a row of Contacts or Activity', () => {
  it.each([
    ['plain', false],
    ['selected', true]
  ])('%s, has the corners of a row of the room list', (_state, isSelected) => {
    renderBoth(isSelected)
    expect(corners('Alice Martin')).toEqual(corners('Design team'))
  })

  it.each([
    ['plain', false],
    ['selected', true]
  ])('%s, is a pill of 12 px', (_state, isSelected) => {
    renderBoth(isSelected)
    expect(corners('Alice Martin')).toEqual([12, 12, 12, 12])
  })

  it('stays 8 px in from each edge of the list', () => {
    renderBoth(false)
    const button = screen.getByRole('button', { name: 'Alice Martin' })
    const item = button.closest('li')
    if (!item) throw new Error('no list item')
    const gap = (side: 'left' | 'right'): number =>
      [
        getComputedStyle(item).getPropertyValue(`margin-${side}`),
        getComputedStyle(item).getPropertyValue(`padding-${side}`),
        getComputedStyle(button).getPropertyValue(`margin-${side}`)
      ]
        // jsdom keeps the spacing unit of the theme as written: it is 8 px
        .map(length => length.replace('var(--twake-spacing)', '8px'))
        .reduce((sum, length) => sum + (px(length) || 0), 0)
    expect(gap('left')).toBe(8)
    expect(gap('right')).toBe(8)
  })
})
