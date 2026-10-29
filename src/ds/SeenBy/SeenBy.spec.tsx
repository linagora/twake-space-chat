/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { SeenBy } from './SeenBy'

describe('SeenBy', () => {
  it('lists every reader with the time once pressed, past the five avatars', () => {
    const onOpen = jest.fn()
    const names = ['Ana', 'Ben', 'Cid', 'Dan', 'Eve', 'Fay', 'Gus']
    const rowClick = jest.fn()
    renderWithTheme(
      <SeenBy
        variant="avatars"
        label="Seen by Ana, Ben and 5 others"
        avatars={names.map(name => (
          <span key={name}>{name}</span>
        ))}
        listLabel="Seen by"
        rows={names.map(name => ({
          key: name,
          label: name,
          secondary: '10:42',
          avatar: null,
          onClick: rowClick
        }))}
        onOpen={onOpen}
      />
    )
    expect(screen.getByText('+2')).toBeTruthy()

    fireEvent.click(
      screen.getByRole('button', { name: 'Seen by Ana, Ben and 5 others' })
    )

    expect(onOpen).toHaveBeenCalledTimes(1)
    const list = screen.getByRole('menu', { name: 'Seen by' })
    expect(list.querySelectorAll('[data-testid="seen-by-row"]')).toHaveLength(7)
    fireEvent.click(screen.getByRole('menuitem', { name: /Gus/ }))
    expect(rowClick).toHaveBeenCalledTimes(1)
  })
})
