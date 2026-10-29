/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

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
})
