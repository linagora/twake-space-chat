/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { SeenBy } from './SeenBy'

describe('SeenBy', () => {
  it('shows five avatars then a count, named, with nothing to press', () => {
    const names = ['Ana', 'Ben', 'Cid', 'Dan', 'Eve', 'Fay', 'Gus']
    renderWithTheme(
      <SeenBy
        variant="avatars"
        label="Seen by Ana, Ben and 5 others"
        avatars={names.map(name => (
          <span key={name}>{name}</span>
        ))}
      />
    )
    expect(screen.getByText('+2')).toBeTruthy()
    expect(
      screen.getByRole('img', { name: 'Seen by Ana, Ben and 5 others' })
    ).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('lists every reader with the time once pressed, given a list (D501)', () => {
    const onOpenChange = jest.fn()
    const rowClick = jest.fn()
    const names = ['Ana', 'Ben', 'Cid', 'Dan', 'Eve', 'Fay', 'Gus']
    renderWithTheme(
      <SeenBy
        variant="avatars"
        label="Seen by Ana, Ben and 5 others"
        avatars={names.map(name => (
          <span key={name}>{name}</span>
        ))}
        list={{
          label: 'Seen by',
          rows: names.map(name => ({
            key: name,
            label: name,
            secondary: '10:42',
            avatar: null,
            onClick: rowClick
          })),
          onOpenChange
        }}
      />
    )

    fireEvent.click(
      screen.getByRole('button', { name: 'Seen by Ana, Ben and 5 others' })
    )

    expect(onOpenChange).toHaveBeenLastCalledWith(true)
    const list = screen.getByRole('menu', { name: 'Seen by' })
    expect(list.querySelectorAll('[data-testid="seen-by-row"]')).toHaveLength(7)
    fireEvent.click(screen.getByRole('menuitem', { name: /Gus/ }))
    expect(rowClick).toHaveBeenCalledTimes(1)
    expect(onOpenChange).toHaveBeenLastCalledWith(false)
  })
})
