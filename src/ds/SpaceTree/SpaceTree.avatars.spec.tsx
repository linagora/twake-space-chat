/** @jest-environment jsdom */
import { screen, within } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { SpaceTree, type SpaceTreeItem } from './SpaceTree'

// « Move to a Space »: each space row shows the logo of the space, or its
// initials where it has none (as everywhere in the app). Assumed contract:
// `SpaceTreeItem.avatarUrl?: string | null`.
const items: SpaceTreeItem[] = [
  {
    id: '!a',
    name: 'Alpha Team',
    depth: 0,
    isCurrent: false,
    avatarUrl: 'blob:alpha-logo'
  },
  { id: '!b', name: 'Beta Crew', depth: 1, isCurrent: true, avatarUrl: null },
  { id: '!c', name: 'Gamma', depth: 0, isCurrent: false }
]

const row = (name: string): HTMLElement =>
  screen.getByRole('treeitem', { name: new RegExp(name) })

describe('SpaceTree avatars', () => {
  it('shows the logo of a space that has one', () => {
    renderWithTheme(<SpaceTree items={items} label="Move" onPick={jest.fn()} />)

    const img = row('Alpha Team').querySelector('img')
    expect(img?.getAttribute('src')).toBe('blob:alpha-logo')
  })

  it('shows the initials of a space without a logo', () => {
    renderWithTheme(<SpaceTree items={items} label="Move" onPick={jest.fn()} />)

    expect(row('Beta Crew').querySelector('img')).toBeNull()
    expect(within(row('Beta Crew')).getByText('BC')).toBeTruthy()
    expect(row('Gamma').querySelector('img')).toBeNull()
    expect(within(row('Gamma')).getByText('GA')).toBeTruthy()
  })

  it('keeps the name of a row the name alone, the initials being decoration', () => {
    renderWithTheme(<SpaceTree items={items} label="Move" onPick={jest.fn()} />)

    expect(screen.getByRole('treeitem', { name: 'Beta Crew' })).toBeTruthy()
  })
  it('keeps the room of a logo, empty, on a row that stands for no space', () => {
    renderWithTheme(
      <SpaceTree
        items={[
          { id: '!a', name: 'Alpha', depth: 0, isCurrent: false },
          {
            id: 'none',
            name: 'No space',
            depth: 0,
            isCurrent: true,
            hasNoAvatar: true
          }
        ]}
        label="Move"
        onPick={jest.fn()}
      />
    )
    const none = row('No space')
    const spacer = none.firstElementChild as HTMLElement

    expect(none.querySelector('img')).toBeNull()
    expect(spacer.textContent).toBe('')
    expect(getComputedStyle(spacer).width).toBe('28px')
    // A long name must not squeeze the room kept for the logo
    expect(getComputedStyle(spacer).flexShrink).toBe('0')
  })
})
