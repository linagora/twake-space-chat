/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { fadesAndMovesOf, withAncestors } from '@/test/motion'
import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { EASE_OUT } from '../motion'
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

// The menu of a message is opened tens of times a day (Emil skills audit,
// Dxxx): at a right click it is there at once, as a context menu; from its
// « … » it opens in 150 ms on the curve of the app (EASE_OUT); it closes at
// once, nothing waits for its exit, and the keyboard is in it as it opens.
describe('MessageToolbarMenu, its motion', () => {
  const items = [
    { label: 'Copy', icon: null, onClick: jest.fn() },
    { label: 'Delete', icon: null, onClick: jest.fn() }
  ]
  let anchor: HTMLElement
  beforeEach(() => {
    anchor = document.createElement('button')
    document.body.append(anchor)
    // jsdom lays nothing out: a menu as tall as a real one (about 10 rows)
    jest
      .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
      .mockReturnValue(300)
  })
  afterEach(() => {
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  const motionsOfMenu = (): ReturnType<typeof fadesAndMovesOf> =>
    withAncestors(screen.getByRole('menuitem', { name: 'Copy' })).flatMap(
      fadesAndMovesOf
    )

  it('opens at once at the pointer of a right click', () => {
    renderWithTheme(
      <MessageToolbarMenu
        anchor={null}
        point={{ top: 40, left: 40 }}
        onClose={jest.fn()}
        items={items}
      />
    )

    expect(Math.max(0, ...motionsOfMenu().map(({ ms }) => ms))).toBe(0)
  })

  it('opens from its « … » in 150 ms, on the curve of the app', () => {
    renderWithTheme(
      <MessageToolbarMenu anchor={anchor} onClose={jest.fn()} items={items} />
    )

    const motions = motionsOfMenu()
    expect(Math.max(0, ...motions.map(({ ms }) => ms))).toBe(150)
    expect(motions.map(({ easing }) => easing)).toContain(EASE_OUT)
    // What moves eases out: it starts fast, never slow
    motions
      .filter(({ property }) => property === 'transform')
      .forEach(({ easing }) => {
        expect(easing).toBe(EASE_OUT)
      })
  })

  it('closes at once: nothing waits for its exit', () => {
    jest.useFakeTimers()
    const view = renderWithTheme(
      <MessageToolbarMenu anchor={anchor} onClose={jest.fn()} items={items} />
    )
    act(() => {
      jest.advanceTimersByTime(1000)
    })

    view.rerender(
      themed(
        <MessageToolbarMenu anchor={null} onClose={jest.fn()} items={items} />
      )
    )
    act(() => {
      jest.advanceTimersByTime(0)
    })

    // Gone from the page, not only from the screen reader: a menu still
    // fading out keeps its backdrop, which takes the next click
    expect(screen.queryByText('Copy')).toBeNull()
  })

  it('has the keyboard as it opens, not once it has entered', () => {
    jest.useFakeTimers()
    renderWithTheme(
      <MessageToolbarMenu
        anchor={anchor}
        label="Message actions"
        header={
          <div role="toolbar" aria-label="Quick">
            <button tabIndex={0}>Reply</button>
          </div>
        }
        onClose={jest.fn()}
        items={items}
      />
    )

    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Reply' })
    )
  })
})
