/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'
import { TASKS_GREEN, paintsWithOwnGradient } from '@/test/tasksAppIcon'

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

  it('offers « Create a task » after the meeting, as a dialog opener', () => {
    const onClick = jest.fn()
    renderWithTheme(
      <AttachMenu
        attachLabel="Attach"
        disabled={false}
        meeting={{ label: 'Schedule a meeting', onClick: () => undefined }}
        task={{ label: 'Create a task', onClick }}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Attach' }))

    expect(
      screen.getAllByRole('menuitem').map(item => item.textContent)
    ).toEqual(['Schedule a meeting', 'Create a task'])
    const item = screen.getByRole('menuitem', { name: 'Create a task' })
    expect(item.getAttribute('data-testid')).toBe('composer-task')
    expect(item.getAttribute('aria-haspopup')).toBe('dialog')
    fireEvent.click(item)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('shows the green icon of Twake Tasks on « Create a task », drawn with its own gradient', () => {
    renderWithTheme(
      <AttachMenu
        attachLabel="Attach"
        disabled={false}
        meeting={{ label: 'Schedule a meeting', onClick: () => undefined }}
        task={{ label: 'Create a task', onClick: () => undefined }}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Attach' }))

    expect(
      paintsWithOwnGradient(
        screen.getByRole('menuitem', { name: 'Create a task' }),
        TASKS_GREEN
      )
    ).toBe(true)
  })

  it('offers no task without one', () => {
    renderWithTheme(
      <AttachMenu
        attachLabel="Attach"
        disabled={false}
        meeting={{ label: 'Schedule a meeting', onClick: () => undefined }}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Attach' }))

    expect(screen.queryByRole('menuitem', { name: 'Create a task' })).toBeNull()
  })
})
