/** @jest-environment jsdom */
// Clément, 2026-11-19: « la ligne sélectionnée a la même distance du bord à
// gauche et à droite (à droite l'écart vient de la barre de défilement, je
// le veux identique à gauche) et des coins arrondis comme WhatsApp. »
import { cleanup, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { px } from '@/test/cssPx'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomRow, type RoomRowProps } from './RoomRow'

/** An unset length is 0 px. */
const len = (value: string): number => px(value) || 0

const INSET = 8
const RADIUS = 12

const rowOf = (props: Partial<RoomRowProps> = {}): ReactElement => (
  <ul>
    <RoomRow
      name="Design team"
      unreadCount={0}
      hasMention={false}
      isSelected
      onOpen={() => undefined}
      unreadLabel="3 unread messages"
      {...props}
    />
  </ul>
)

const selected = (): { item: HTMLElement; button: HTMLElement } => {
  const button = screen
    .getByTestId('room-avatar')
    .closest<HTMLElement>('[aria-current="page"]')
  const item = button?.closest('li')
  if (!button || !item) throw new Error('no selected row')
  return { item, button }
}

/** Space between the edge of the list item and the grey rectangle. */
const gap = (side: 'Left' | 'Right'): number => {
  const { item, button } = selected()
  const of = (el: HTMLElement, kind: 'margin' | 'padding'): number =>
    len(getComputedStyle(el).getPropertyValue(`${kind}-${side.toLowerCase()}`))
  return of(item, 'margin') + of(item, 'padding') + of(button, 'margin')
}

afterEach(cleanup)

describe('the selected room row', () => {
  it('is as far from the left edge of the list as from the right one', () => {
    renderWithTheme(rowOf())
    expect(gap('Left')).toBe(gap('Right'))
  })

  it('stays 8 px in from each edge, so the grey does not touch them', () => {
    renderWithTheme(rowOf())
    expect(gap('Left')).toBe(INSET)
    expect(gap('Right')).toBe(INSET)
  })

  it('has rounded corners as a pill of 12 px, like WhatsApp', () => {
    renderWithTheme(rowOf())
    expect(len(getComputedStyle(selected().button).borderTopLeftRadius)).toBe(
      RADIUS
    )
    expect(
      len(getComputedStyle(selected().button).borderBottomRightRadius)
    ).toBe(RADIUS)
  })
})
