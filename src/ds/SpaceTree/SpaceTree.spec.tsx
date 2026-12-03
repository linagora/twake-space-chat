/** @jest-environment jsdom */
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { StrictMode, useState, type ReactElement } from 'react'

import { Dialog } from '@linagora/twake-mui'

import { renderWithTheme } from '@/test/renderWithTheme'

import { SpaceTree, type SpaceTreeItem } from './SpaceTree'

const items: SpaceTreeItem[] = [
  { id: '!a', name: 'Alpha', depth: 0, isCurrent: false },
  { id: '!b', name: 'Beta', depth: 1, isCurrent: true },
  { id: 'none', name: 'No space', depth: 0, isCurrent: false }
]

describe('SpaceTree', () => {
  it('shows one enabled row per space in a labelled tree', () => {
    renderWithTheme(<SpaceTree items={items} label="Move" onPick={jest.fn()} />)

    expect(screen.getByRole('tree', { name: 'Move' })).not.toBeNull()
    const rows = screen.getAllByRole('treeitem')
    expect(rows).toEqual(
      ['Alpha', 'Beta', 'No space'].map(name =>
        screen.getByRole('treeitem', { name })
      )
    )
    for (const row of rows)
      expect(row.getAttribute('aria-disabled')).not.toBe('true')
  })

  it('tells the level of each row, one more than its depth', () => {
    renderWithTheme(<SpaceTree items={items} label="Move" onPick={jest.fn()} />)

    expect(
      screen.getAllByRole('treeitem').map(r => r.getAttribute('aria-level'))
    ).toEqual(['1', '2', '1'])
  })

  it('marks only the space the room is in as current', () => {
    renderWithTheme(<SpaceTree items={items} label="Move" onPick={jest.fn()} />)

    expect(
      screen.getAllByRole('treeitem').map(r => r.getAttribute('aria-current'))
    ).toEqual([null, 'true', null])
  })

  it('picks the id of the row clicked', () => {
    const onPick = jest.fn()
    renderWithTheme(<SpaceTree items={items} label="Move" onPick={onPick} />)

    fireEvent.click(screen.getByRole('treeitem', { name: 'Beta' }))
    fireEvent.click(screen.getByRole('treeitem', { name: 'No space' }))

    expect(onPick.mock.calls).toEqual([['!b'], ['none']])
  })

  it('takes no click while disabled', () => {
    const onPick = jest.fn()
    renderWithTheme(
      <SpaceTree items={items} label="Move" disabled onPick={onPick} />
    )

    for (const row of screen.getAllByRole('treeitem')) {
      expect(row.getAttribute('aria-disabled')).toBe('true')
      fireEvent.click(row)
    }
    expect(onPick).not.toHaveBeenCalled()
  })

  // The audit of the real app: every row had padding-left 16px, the depth
  // was lost. Read from the styles emotion injects (jsdom cascades them).
  it('indents a row more than its parent, level after level', () => {
    const deep: SpaceTreeItem[] = [
      { id: '!a', name: 'Alpha', depth: 0, isCurrent: false },
      { id: '!b', name: 'Beta', depth: 1, isCurrent: false },
      { id: '!c', name: 'Gamma', depth: 2, isCurrent: false }
    ]
    renderWithTheme(<SpaceTree items={deep} label="Move" onPick={jest.fn()} />)

    const pads = screen
      .getAllByRole('treeitem')
      .map(r => parseFloat(getComputedStyle(r).paddingLeft))
    const sorted = [...pads].sort((a, b) => a - b)
    expect(new Set(pads).size).toBe(3)
    expect(pads).toEqual(sorted)
    // Each level steps in far enough to be seen, not by a hair
    const [p0, p1, p2] = pads
    if (p0 === undefined || p1 === undefined || p2 === undefined)
      throw new Error('expected three rows')
    expect(p1 - p0).toBeGreaterThanOrEqual(16)
    expect(p2 - p1).toBeGreaterThanOrEqual(16)
  })

  it('shows a visible mark on the current row only', () => {
    renderWithTheme(<SpaceTree items={items} label="Move" onPick={jest.fn()} />)

    const rows = screen.getAllByRole('treeitem')
    expect(
      rows.map(r => within(r).queryByTestId('space-current-mark') !== null)
    ).toEqual([false, true, false])
  })

  describe('keyboard (ARIA tree)', () => {
    const press = (key: string): void => {
      const target = document.activeElement as HTMLElement
      fireEvent.keyDown(target, { key })
      fireEvent.keyUp(target, { key })
    }
    const tabIndexes = (): (string | null)[] =>
      screen.getAllByRole('treeitem').map(r => r.getAttribute('tabindex'))

    it('puts only the current row in the tab order, the others at -1', () => {
      renderWithTheme(
        <SpaceTree items={items} label="Move" onPick={jest.fn()} />
      )

      expect(tabIndexes()).toEqual(['-1', '0', '-1'])
    })

    it('puts only the first row in the tab order when none is current', () => {
      renderWithTheme(
        <SpaceTree
          items={items.map(i => ({ ...i, isCurrent: false }))}
          label="Move"
          onPick={jest.fn()}
        />
      )

      expect(tabIndexes()).toEqual(['0', '-1', '-1'])
    })

    it('moves the focus with the arrows, Home and End', () => {
      renderWithTheme(
        <SpaceTree items={items} label="Move" onPick={jest.fn()} />
      )
      const [alpha, beta, none] = screen.getAllByRole('treeitem') as [
        HTMLElement,
        HTMLElement,
        HTMLElement
      ]

      beta.focus()
      press('ArrowDown')
      expect(document.activeElement).toBe(none)
      press('ArrowUp')
      expect(document.activeElement).toBe(beta)
      press('Home')
      expect(document.activeElement).toBe(alpha)
      press('End')
      expect(document.activeElement).toBe(none)
    })

    // Alt+↑/↓ move between rooms (Settings › Shortcuts), not in the tree
    it.each([
      ['Alt+↓', { key: 'ArrowDown', altKey: true }],
      ['Alt+↑', { key: 'ArrowUp', altKey: true }],
      ['Ctrl+Home', { key: 'Home', ctrlKey: true }],
      ['⌘+End', { key: 'End', metaKey: true }]
    ])('leaves %s to the page: the focus stays on its row', (_name, init) => {
      renderWithTheme(
        <SpaceTree items={items} label="Move" onPick={jest.fn()} />
      )
      const beta = screen.getByRole('treeitem', { name: 'Beta' })
      beta.focus()

      const allowed = fireEvent.keyDown(beta, init)

      expect(allowed).toBe(true)
      expect(document.activeElement).toBe(beta)
    })

    it('picks the focused row with Enter and with Space', () => {
      const onPick = jest.fn()
      renderWithTheme(<SpaceTree items={items} label="Move" onPick={onPick} />)

      screen.getByRole('treeitem', { name: 'Alpha' }).focus()
      press('Enter')
      press('ArrowDown')
      press(' ')

      expect(onPick.mock.calls).toEqual([['!a'], ['!b']])
    })
  })
})

// The app runs in <StrictMode> (src/app/main.tsx): in dev it unmounts and
// remounts the effects once, and the focus trap of the dialog must not keep
// the focus off the row the room is in.
function OpenerAndDialog({ rows }: { rows: SpaceTreeItem[] }): ReactElement {
  const [isOpen, setOpen] = useState(false)
  return (
    <>
      <button
        onClick={() => {
          setOpen(true)
        }}
      >
        Open
      </button>
      <Dialog open={isOpen} aria-label="Move">
        <SpaceTree items={rows} label="Move" onPick={jest.fn()} />
      </Dialog>
    </>
  )
}

describe('SpaceTree in a dialog under StrictMode', () => {
  it.each([
    ['the current space', items, 'Beta'],
    [
      'No space, when the room has no parent',
      items.map(i => ({ ...i, isCurrent: i.id === 'none' })),
      'No space'
    ]
  ])('opens with the focus on %s, not on the dialog', async (_, rows, name) => {
    renderWithTheme(
      <StrictMode>
        <OpenerAndDialog rows={rows} />
      </StrictMode>
    )
    const opener = screen.getByRole('button', { name: 'Open' })
    opener.focus()
    fireEvent.click(opener)
    const dialog = await screen.findByRole('dialog')
    await new Promise(resolve => setTimeout(resolve, 300))

    const row = screen.getByRole('treeitem', { name })
    await waitFor(() => {
      expect(document.activeElement).toBe(row)
    })
    expect(document.activeElement).not.toBe(dialog)
  })
})

// D632: a name with no break (a bridged id, a long German word) never pushes
// the row wider than its dialog. The name was bare text in the flex button:
// an item that cannot shrink under its longest word.
describe('SpaceTree, a name with no break', () => {
  const name = 'Benachrichtigungseinstellungen'.repeat(4)

  it('gives the name a box of its own that may shrink and cuts it', () => {
    renderWithTheme(
      <SpaceTree
        items={[{ id: '!a', name, depth: 0, isCurrent: false }]}
        label="Move"
        onPick={jest.fn()}
      />
    )

    const row = screen.getByRole('treeitem', { name })
    const text = within(row).getByText(name)
    expect(text).not.toBe(row)
    const style = getComputedStyle(text)
    expect(style.minWidth).toBe('0')
    expect(
      ['anywhere', 'break-word'].includes(style.overflowWrap) ||
        style.textOverflow === 'ellipsis'
    ).toBe(true)
  })
})
