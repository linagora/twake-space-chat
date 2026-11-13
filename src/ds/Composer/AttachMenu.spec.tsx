/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { AttachMenu } from './AttachMenu'

/*
 * The « + » of the composer: a menu as soon as it has something besides the
 * files of the computer, even a single thing.
 */
describe('the « + » of the composer', () => {
  it('opens a menu with the only dialog it offers', () => {
    const onClick = jest.fn()
    renderWithTheme(
      <AttachMenu
        attachLabel="Attach"
        disabled={false}
        meeting={{ label: 'Schedule a meeting', onClick }}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Attach' }))
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Schedule a meeting' })
    )

    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('offers the files of the computer beside a dialog', () => {
    renderWithTheme(
      <AttachMenu
        attachLabel="Attach"
        computerLabel="From the computer"
        disabled={false}
        onAttach={() => undefined}
        meeting={{ label: 'Schedule a meeting', onClick: () => undefined }}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Attach' }))

    expect(
      screen.getAllByRole('menuitem').map(item => item.textContent)
    ).toEqual(['From the computer', 'Schedule a meeting'])
  })
})
