/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { MessageToolbarMenu } from './MessageToolbar'

describe('MessageToolbarMenu', () => {
  it('puts the keyboard on its first item when it has no toolbar', async () => {
    const anchor = document.createElement('button')
    document.body.append(anchor)
    renderWithTheme(
      <MessageToolbarMenu
        anchor={anchor}
        placement="below"
        onClose={jest.fn()}
        items={[
          { label: 'Mark as unread', icon: null, onClick: jest.fn() },
          { label: 'Leave', icon: null, onClick: jest.fn() }
        ]}
      />
    )

    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByRole('menuitem', { name: 'Mark as unread' })
      )
    })
  })

  it('puts the keyboard on the first action of its toolbar, and names the menu', async () => {
    const anchor = document.createElement('button')
    document.body.append(anchor)
    renderWithTheme(
      <MessageToolbarMenu
        anchor={anchor}
        label="Message actions"
        header={
          <div role="toolbar" aria-label="Quick">
            <button tabIndex={0}>Reply</button>
            <button tabIndex={-1}>Forward</button>
          </div>
        }
        onClose={jest.fn()}
        items={[{ label: 'Copy', icon: null, onClick: jest.fn() }]}
      />
    )

    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Reply' })
      )
    })
    expect(screen.getByRole('menu', { name: 'Message actions' })).toBeTruthy()
  })

  it('opens the readers with arrow right and a press on one opens it', async () => {
    const anchor = document.createElement('button')
    document.body.append(anchor)
    const open = jest.fn()
    const onClose = jest.fn()
    renderWithTheme(
      <MessageToolbarMenu
        anchor={anchor}
        placement="below"
        onClose={onClose}
        items={[
          {
            label: '2 Seen',
            icon: null,
            onClick: jest.fn(),
            submenu: {
              label: 'Seen by',
              rows: [
                { key: 'a', label: 'Marie', avatar: null, onClick: open },
                { key: 'b', label: 'Pierre', avatar: null, onClick: jest.fn() }
              ]
            }
          }
        ]}
      />
    )

    const item = screen.getByRole('menuitem', { name: '2 Seen' })
    expect(screen.queryByRole('menuitem', { name: 'Marie' })).toBeNull()
    fireEvent.keyDown(item, { key: 'ArrowRight' })
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Marie' }))

    expect(open).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('opens a submenu on hover only once the pointer rests on its item', () => {
    jest.useFakeTimers()
    const anchor = document.createElement('button')
    document.body.append(anchor)
    renderWithTheme(
      <MessageToolbarMenu
        anchor={anchor}
        placement="below"
        onClose={jest.fn()}
        items={[
          {
            label: '2 Seen',
            icon: null,
            onClick: jest.fn(),
            submenu: {
              label: 'Seen by',
              rows: [
                { key: 'a', label: 'Marie', avatar: null, onClick: jest.fn() }
              ]
            }
          }
        ]}
      />
    )
    const item = screen.getByRole('menuitem', { name: '2 Seen' })

    // Crossed on the way to the reactions: nothing opens
    fireEvent.mouseEnter(item)
    fireEvent.mouseLeave(item)
    act(() => {
      jest.advanceTimersByTime(1000)
    })
    expect(screen.queryByRole('menuitem', { name: 'Marie' })).toBeNull()

    fireEvent.mouseEnter(item)
    act(() => {
      jest.advanceTimersByTime(300)
    })
    expect(screen.getByRole('menuitem', { name: 'Marie' })).toBeTruthy()
    jest.useRealTimers()
  })
})

describe('MessageToolbarMenu, closed', () => {
  it('builds no menu until it has an anchor', () => {
    const anchor = document.createElement('button')
    document.body.append(anchor)
    const items = [{ label: 'Leave', icon: null, onClick: jest.fn() }]
    const { rerender } = renderWithTheme(
      <MessageToolbarMenu anchor={null} onClose={jest.fn()} items={items} />
    )
    expect(screen.queryByRole('menuitem')).toBeNull()
    rerender(
      themed(
        <MessageToolbarMenu anchor={anchor} onClose={jest.fn()} items={items} />
      )
    )
    expect(screen.getByRole('menuitem', { name: 'Leave' })).toBeTruthy()
  })
})
