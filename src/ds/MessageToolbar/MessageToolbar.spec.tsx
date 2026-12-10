/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { useEffect, useState, type ReactElement } from 'react'

import { CalendarToday, Icon } from '@linagora/twake-icons'

import { declared, rulesForReducedTransparency } from '@/test/cssRules'
import { fadesAndMovesOf, withAncestors } from '@/test/motion'
import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { DensityProvider } from '../Density/Density'
import { EASE_OUT } from '../motion'
import {
  MessageHoverReactions,
  MessageToolbar,
  MessageToolbarMenu
} from './MessageToolbar'

describe('MessageToolbarMenu', () => {
  it('draws the icon of a destructive item without filling its transparent box', () => {
    const anchor = document.createElement('button')
    document.body.append(anchor)
    renderWithTheme(
      <MessageToolbarMenu
        anchor={anchor}
        placement="below"
        onClose={jest.fn()}
        items={[
          {
            label: 'Remove',
            icon: <Icon icon={CalendarToday} />,
            isDestructive: true,
            onClick: jest.fn()
          }
        ]}
      />
    )

    const box = screen
      .getByRole('menuitem', { name: 'Remove' })
      .querySelector('svg path[fill="none"]')

    if (!box) throw new Error('the empty box path is missing')
    expect(getComputedStyle(box).fill).toBe('none')
  })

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

describe('MessageToolbarMenu, a row of a submenu', () => {
  it('shows what the row carries at its end', async () => {
    const anchor = document.createElement('button')
    document.body.append(anchor)
    renderWithTheme(
      <MessageToolbarMenu
        anchor={anchor}
        placement="below"
        onClose={jest.fn()}
        items={[
          {
            label: 'Reactions',
            icon: null,
            onClick: jest.fn(),
            submenu: {
              label: 'Who reacted',
              rows: [
                {
                  key: 'a',
                  label: 'Marie',
                  onClick: jest.fn(),
                  trailing: <span data-testid="row-end">😲❤️</span>
                },
                { key: 'b', label: 'Pierre', onClick: jest.fn() }
              ]
            }
          }
        ]}
      />
    )

    fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Reactions' }), {
      key: 'ArrowRight'
    })
    const marie = await screen.findByRole('menuitem', { name: /Marie/ })
    expect(within(marie).getByTestId('row-end').textContent).toBe('😲❤️')
    expect(
      within(screen.getByRole('menuitem', { name: 'Pierre' })).queryByTestId(
        'row-end'
      )
    ).toBeNull()
  })
})

describe('MessageToolbarMenu, its density', () => {
  function renderMenu(compact?: boolean): void {
    const anchor = document.createElement('button')
    document.body.append(anchor)
    const menu = (
      <MessageToolbarMenu
        anchor={anchor}
        placement="below"
        onClose={jest.fn()}
        items={[
          { label: 'Copy', icon: null, onClick: jest.fn() },
          {
            label: 'Reactions',
            icon: null,
            startsSection: true,
            onClick: jest.fn(),
            submenu: {
              label: 'Who reacted',
              rows: [{ key: 'a', label: 'Marie', onClick: jest.fn() }]
            }
          }
        ]}
      />
    )
    renderWithTheme(
      compact === undefined ? (
        menu
      ) : (
        <DensityProvider compact={compact}>{menu}</DensityProvider>
      )
    )
  }
  const minHeight = (el: HTMLElement): string => getComputedStyle(el).minHeight

  // jsdom leaves the spacing of the theme unresolved: « calc(0.5 * var(…)) »
  // is 4 px for a unit of 8 px
  const gapAbove = (el: HTMLElement): number => {
    const value = getComputedStyle(el).marginTop
    const factor = /calc\(([\d.]+) \*/.exec(value)?.[1]
    return factor === undefined ? parseFloat(value) : parseFloat(factor) * 8
  }

  it('keeps its items 32 px high in the comfortable density', () => {
    renderMenu()
    expect(minHeight(screen.getByRole('menuitem', { name: 'Copy' }))).toBe(
      '32px'
    )
  })

  it('makes its items 24 px high in Compact, the floor of WCAG 2.2 AA', () => {
    renderMenu(true)
    expect(minHeight(screen.getByRole('menuitem', { name: 'Copy' }))).toBe(
      '24px'
    )
  })

  it('makes the rows of a submenu 24 px high in Compact', async () => {
    renderMenu(true)
    fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Reactions' }), {
      key: 'ArrowRight'
    })
    expect(
      minHeight(await screen.findByRole('menuitem', { name: 'Marie' }))
    ).toBe('24px')
  })

  it('tightens the line between sections to 2 px in Compact, 4 px otherwise', () => {
    renderMenu(true)
    expect(gapAbove(screen.getByRole('separator'))).toBe(2)
  })

  it('keeps the line between sections 4 px in the comfortable density', () => {
    renderMenu()
    expect(gapAbove(screen.getByRole('separator'))).toBe(4)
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
// D633): at a right click it is there at once, as a context menu; from its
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

// Bob, 2026-11-09: the readers of « Seen » (and the languages of « Translate »)
// stayed open when the pointer moved on to another item of the menu. A
// submenu follows the pointer: another item closes it, leaving both the item
// and the submenu closes it, going into the submenu keeps it.
describe('MessageToolbarMenu, a submenu follows the pointer', () => {
  afterEach(() => {
    jest.useRealTimers()
  })

  const items = [
    { label: 'Copy', icon: null, onClick: jest.fn() },
    {
      label: 'Translate',
      icon: null,
      onClick: jest.fn(),
      submenu: {
        label: 'Languages',
        rows: [
          { key: 'en', label: 'English', onClick: jest.fn() },
          { key: 'fr', label: 'French', onClick: jest.fn() }
        ]
      }
    },
    {
      label: '2 Seen',
      icon: null,
      onClick: jest.fn(),
      submenu: {
        label: 'Seen by',
        rows: [{ key: 'a', label: 'Marie', avatar: null, onClick: jest.fn() }]
      }
    }
  ]

  const renderMenu = (
    onClose: () => void = jest.fn()
  ): ReturnType<typeof renderWithTheme> & { anchor: HTMLElement } => {
    const anchor = document.createElement('button')
    document.body.append(anchor)
    return {
      anchor,
      ...renderWithTheme(
        <MessageToolbarMenu
          anchor={anchor}
          placement="below"
          onClose={onClose}
          items={items}
        />
      )
    }
  }

  /** The pointer goes from one element to the next, as a browser says it. */
  const movePointer = (from: Element | null, to: Element | null): void => {
    if (from) {
      fireEvent.pointerOut(from, { relatedTarget: to })
      fireEvent.mouseOut(from, { relatedTarget: to })
    }
    if (to) {
      fireEvent.pointerOver(to, { relatedTarget: from })
      fireEvent.mouseOver(to, { relatedTarget: from })
    }
  }

  const wait = (ms: number): void => {
    act(() => {
      jest.advanceTimersByTime(ms)
    })
  }

  /** The items of the menu, taken while nothing hides them. */
  const menuItems = (): Record<'copy' | 'translate' | 'seen', HTMLElement> => ({
    copy: screen.getByRole('menuitem', { name: 'Copy' }),
    translate: screen.getByRole('menuitem', { name: 'Translate' }),
    seen: screen.getByRole('menuitem', { name: '2 Seen' })
  })

  it('leaves the rest of the menu within reach while a submenu is open', () => {
    jest.useFakeTimers()
    renderMenu()
    const { seen } = menuItems()

    movePointer(null, seen)
    wait(300)
    expect(screen.getByRole('menuitem', { name: 'Marie' })).toBeTruthy()

    // Not hidden behind the submenu: the pointer and the readers reach them
    expect(screen.getByRole('menuitem', { name: 'Copy' })).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: 'Translate' })).toBeTruthy()
  })

  it('closes the open submenu when the pointer goes on to another item', () => {
    jest.useFakeTimers()
    renderMenu()
    const { copy, seen } = menuItems()

    movePointer(null, seen)
    wait(300)
    expect(screen.getByRole('menuitem', { name: 'Marie' })).toBeTruthy()

    movePointer(seen, copy)
    wait(300)
    expect(screen.queryByRole('menuitem', { name: 'Marie' })).toBeNull()
    expect(seen.getAttribute('aria-expanded')).toBe('false')
  })

  it('opens the submenu of the next item it rests on, in place of the open one', () => {
    jest.useFakeTimers()
    renderMenu()
    const { translate, seen } = menuItems()

    movePointer(null, translate)
    wait(300)
    expect(screen.getByRole('menuitem', { name: 'English' })).toBeTruthy()

    movePointer(translate, seen)
    wait(300)
    expect(screen.getByRole('menuitem', { name: 'Marie' })).toBeTruthy()
    expect(screen.queryByRole('menuitem', { name: 'English' })).toBeNull()
    expect(translate.getAttribute('aria-expanded')).toBe('false')
  })

  it('closes the submenu when the pointer leaves its item without going into it', () => {
    jest.useFakeTimers()
    renderMenu()
    const { seen } = menuItems()

    movePointer(null, seen)
    wait(300)
    expect(screen.getByRole('menuitem', { name: 'Marie' })).toBeTruthy()

    movePointer(seen, null)
    wait(1000)
    expect(screen.queryByRole('menuitem', { name: 'Marie' })).toBeNull()
    // The menu itself stays
    expect(seen.isConnected).toBe(true)
  })

  it('keeps the submenu open while the pointer goes from its item into it', () => {
    jest.useFakeTimers()
    const onClose = jest.fn()
    renderMenu(onClose)
    const { seen } = menuItems()

    movePointer(null, seen)
    wait(300)
    const marie = screen.getByRole('menuitem', { name: 'Marie' })

    movePointer(seen, marie)
    wait(1000)
    expect(screen.getByRole('menuitem', { name: 'Marie' })).toBe(marie)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('closes the submenu once the pointer leaves it too', () => {
    jest.useFakeTimers()
    renderMenu()
    const { seen } = menuItems()

    movePointer(null, seen)
    wait(300)
    const marie = screen.getByRole('menuitem', { name: 'Marie' })
    movePointer(seen, marie)
    wait(300)

    movePointer(marie, null)
    wait(1000)
    expect(screen.queryByRole('menuitem', { name: 'Marie' })).toBeNull()
    expect(seen.isConnected).toBe(true)
  })

  it('arrow left in the submenu closes it and puts the keyboard back on its item', async () => {
    const onClose = jest.fn()
    renderMenu(onClose)
    const { seen } = menuItems()
    seen.focus()

    fireEvent.keyDown(seen, { key: 'ArrowRight' })
    const marie = await screen.findByRole('menuitem', { name: 'Marie' })
    fireEvent.keyDown(marie, { key: 'ArrowLeft' })

    await waitFor(() => {
      expect(screen.queryByRole('menuitem', { name: 'Marie' })).toBeNull()
    })
    await waitFor(() => {
      expect(document.activeElement).toBe(seen)
    })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('Escape in the submenu closes it alone, the menu stays', async () => {
    const onClose = jest.fn()
    renderMenu(onClose)
    const { seen } = menuItems()
    seen.focus()

    fireEvent.keyDown(seen, { key: 'ArrowRight' })
    const marie = await screen.findByRole('menuitem', { name: 'Marie' })
    fireEvent.keyDown(marie, { key: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByRole('menuitem', { name: 'Marie' })).toBeNull()
    })
    expect(onClose).not.toHaveBeenCalled()
    await waitFor(() => {
      expect(document.activeElement).toBe(seen)
    })
  })

  it('a menu closed and opened again shows none of its old submenu', async () => {
    const { anchor, rerender } = renderMenu()
    const { seen } = menuItems()
    fireEvent.keyDown(seen, { key: 'ArrowRight' })
    expect(await screen.findByRole('menuitem', { name: 'Marie' })).toBeTruthy()

    rerender(
      themed(
        <MessageToolbarMenu
          anchor={null}
          placement="below"
          onClose={jest.fn()}
          items={items}
        />
      )
    )
    await waitFor(() => {
      expect(
        screen.queryByRole('menuitem', { name: 'Copy', hidden: true })
      ).toBeNull()
    })
    rerender(
      themed(
        <MessageToolbarMenu
          anchor={anchor}
          placement="below"
          onClose={jest.fn()}
          items={items}
        />
      )
    )

    expect(
      await screen.findByRole('menuitem', { name: 'Copy', hidden: true })
    ).toBeTruthy()
    expect(
      screen.queryByRole('menuitem', { name: 'Marie', hidden: true })
    ).toBeNull()
  })

  it('arrow right on an item with a submenu puts the keyboard on its first row', async () => {
    renderMenu()
    const { translate } = menuItems()
    translate.focus()

    fireEvent.keyDown(translate, { key: 'ArrowRight' })

    const english = await screen.findByRole('menuitem', { name: 'English' })
    await waitFor(() => {
      expect(document.activeElement).toBe(english)
    })
  })

  it('a press on an item with a submenu puts the keyboard on its first row', async () => {
    const onClose = jest.fn()
    renderMenu(onClose)
    const { seen } = menuItems()

    fireEvent.click(seen)

    const marie = await screen.findByRole('menuitem', { name: 'Marie' })
    await waitFor(() => {
      expect(document.activeElement).toBe(marie)
    })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('a submenu opened by the pointer leaves the keyboard where it was', () => {
    jest.useFakeTimers()
    renderMenu()
    const { copy, seen } = menuItems()
    copy.focus()

    movePointer(null, seen)
    wait(300)

    expect(screen.getByRole('menuitem', { name: 'Marie' })).toBeTruthy()
    expect(document.activeElement).toBe(copy)
  })

  it('a submenu the pointer closes while it holds the keyboard gives it back to its item', () => {
    jest.useFakeTimers()
    renderMenu()
    const { seen } = menuItems()

    movePointer(null, seen)
    wait(300)
    const marie = screen.getByRole('menuitem', { name: 'Marie' })
    movePointer(seen, marie)
    marie.focus()

    movePointer(marie, null)
    wait(1000)

    expect(screen.queryByRole('menuitem', { name: 'Marie' })).toBeNull()
    expect(document.activeElement).toBe(seen)
  })

  it('arrow right on an item without a submenu does nothing', () => {
    const onClose = jest.fn()
    renderMenu(onClose)
    const { copy } = menuItems()
    copy.focus()

    fireEvent.keyDown(copy, { key: 'ArrowRight' })

    expect(screen.queryByRole('menu', { name: 'Languages' })).toBeNull()
    expect(screen.queryByRole('menu', { name: 'Seen by' })).toBeNull()
    expect(items[0]?.onClick).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(copy)
  })
})

const quickActions = (): {
  label: string
  icon: string
  onClick: () => void
}[] => [
  { label: 'React with 👍', icon: '👍', onClick: jest.fn() },
  { label: 'React with ❤️', icon: '❤️', onClick: jest.fn() },
  { label: 'Reply', icon: '↩', onClick: jest.fn() }
]

describe('MessageHoverReactions, a screen that renders it again and again', () => {
  const RENDERS = 60

  // A timeline around the hovered message that renders it again and again,
  // each render asking for the next one: receipts, reactions and counts
  // arriving one after the other while the pointer stays on the message
  function Restless(): ReactElement {
    const [renders, setRenders] = useState(0)
    useEffect(() => {
      if (renders > 0 && renders < RENDERS) setRenders(renders + 1)
    }, [renders])
    return (
      <>
        <button
          type="button"
          onClick={() => {
            setRenders(1)
          }}
        >
          Start
        </button>
        <output aria-label="Renders">{renders}</output>
        <div style={{ position: 'relative' }}>
          <MessageHoverReactions
            label="Quick reactions"
            actions={quickActions()}
          />
        </div>
      </>
    )
  }

  it('the hover toolbar of a message survives a screen that renders it many times in a row', async () => {
    renderWithTheme(<Restless />)

    await act(async () => {
      screen.getByRole('button', { name: 'Start' }).click()
      await new Promise(resolve => {
        setTimeout(resolve, 200)
      })
    })

    // Still on screen, every render done, its buttons there
    expect(screen.getByRole('status', { name: 'Renders' }).textContent).toBe(
      String(RENDERS)
    )
    const toolbar = screen.getByRole('toolbar', { name: 'Quick reactions' })
    expect(within(toolbar).getByRole('button', { name: 'Reply' })).toBeTruthy()
  })
})

describe('MessageToolbar, its keyboard', () => {
  const tabStops = (toolbar: HTMLElement): HTMLElement[] =>
    within(toolbar)
      .getAllByRole('button')
      .filter(button => button.tabIndex === 0)

  it('is one tab stop, on its first button', () => {
    renderWithTheme(
      <MessageToolbar label="Quick reactions" actions={quickActions()} />
    )
    const toolbar = screen.getByRole('toolbar', { name: 'Quick reactions' })

    expect(tabStops(toolbar)).toEqual([
      within(toolbar).getByRole('button', { name: 'React with 👍' })
    ])
  })

  it('the arrows move the keyboard between its buttons, round from one end to the other, the tab stop following', () => {
    renderWithTheme(
      <MessageToolbar label="Quick reactions" actions={quickActions()} />
    )
    const toolbar = screen.getByRole('toolbar', { name: 'Quick reactions' })
    const thumb = within(toolbar).getByRole('button', { name: 'React with 👍' })
    const heart = within(toolbar).getByRole('button', { name: 'React with ❤️' })
    const reply = within(toolbar).getByRole('button', { name: 'Reply' })
    act(() => {
      thumb.focus()
    })

    fireEvent.keyDown(thumb, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(heart)
    expect(tabStops(toolbar)).toEqual([heart])

    fireEvent.keyDown(heart, { key: 'ArrowRight' })
    fireEvent.keyDown(reply, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(thumb)

    fireEvent.keyDown(thumb, { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(reply)
    expect(tabStops(toolbar)).toEqual([reply])
  })

  it('Home and End put the keyboard on its first and last buttons', () => {
    renderWithTheme(
      <MessageToolbar label="Quick reactions" actions={quickActions()} />
    )
    const toolbar = screen.getByRole('toolbar', { name: 'Quick reactions' })
    const thumb = within(toolbar).getByRole('button', { name: 'React with 👍' })
    const reply = within(toolbar).getByRole('button', { name: 'Reply' })
    act(() => {
      thumb.focus()
    })

    fireEvent.keyDown(thumb, { key: 'End' })
    expect(document.activeElement).toBe(reply)
    fireEvent.keyDown(reply, { key: 'Home' })
    expect(document.activeElement).toBe(thumb)
  })

  it('keeps its arrows for itself: the timeline around it does not move', () => {
    const timelineKeys = jest.fn()
    renderWithTheme(
      <div onKeyDown={timelineKeys}>
        <MessageToolbar label="Quick reactions" actions={quickActions()} />
      </div>
    )
    const thumb = screen.getByRole('button', { name: 'React with 👍' })

    fireEvent.keyDown(thumb, { key: 'ArrowRight' })

    expect(timelineKeys).not.toHaveBeenCalled()
  })

  // Alt+↑/↓ and the like are shortcuts of the page (Settings › Shortcuts)
  it.each([
    ['Alt+→', { key: 'ArrowRight', altKey: true }],
    ['Alt+←', { key: 'ArrowLeft', altKey: true }],
    ['Ctrl+End', { key: 'End', ctrlKey: true }],
    ['⌘+Home', { key: 'Home', metaKey: true }]
  ])(
    'leaves %s to the page: the keyboard stays on the action',
    (_name, init) => {
      const pageKeys = jest.fn()
      renderWithTheme(
        <div onKeyDown={pageKeys}>
          <MessageToolbar label="Quick reactions" actions={quickActions()} />
        </div>
      )
      const toolbar = screen.getByRole('toolbar', { name: 'Quick reactions' })
      const heart = within(toolbar).getByRole('button', {
        name: 'React with ❤️'
      })
      act(() => {
        heart.focus()
      })

      const allowed = fireEvent.keyDown(heart, init)

      expect(allowed).toBe(true)
      expect(pageKeys).toHaveBeenCalledTimes(1)
      expect(document.activeElement).toBe(heart)
    }
  )
})

// The strip of quick reactions over the menu is see-through and blurs the
// page behind it; a reader who asks the system for less transparency gets it
// opaque, with no blur.
describe('MessageToolbarMenu, with reduced transparency', () => {
  it('draws its quick reactions on an opaque strip, with no blur', () => {
    const anchor = document.createElement('button')
    document.body.append(anchor)
    renderWithTheme(
      <MessageToolbarMenu
        anchor={anchor}
        label="Message actions"
        header={<button>Reply</button>}
        onClose={jest.fn()}
        items={[{ label: 'Copy', icon: null, onClick: jest.fn() }]}
      />
    )

    const rules = rulesForReducedTransparency(
      screen.getByTestId('message-menu-quick')
    )
    const backgrounds = rules
      .map(rule => declared(rule, 'background-color'))
      .filter((value): value is string => value !== null)
    const blurs = rules
      .map(rule => declared(rule, 'backdrop-filter'))
      .filter((value): value is string => value !== null)

    expect(blurs.at(-1)).toBe('none')
    expect(backgrounds.at(-1)).toBeDefined()
    expect(backgrounds.at(-1)).not.toMatch(/rgba|\/\s*0?\.\d|alpha|color-mix/)
  })
})

// Clément, 2026-12-09: the menu of a message has one « AI » item; it opens a
// submenu whose row « Translate » opens a second one with the languages. A row
// of a submenu may so carry a submenu of its own: by press or arrow right,
// arrow left / Escape step back one level, a pick closes the whole menu.
describe('MessageToolbarMenu, a row of a submenu with a submenu of its own', () => {
  const renderNested = (
    onClose: () => void = jest.fn(),
    onFrench: () => void = jest.fn()
  ): void => {
    const anchor = document.createElement('button')
    document.body.append(anchor)
    renderWithTheme(
      <MessageToolbarMenu
        anchor={anchor}
        placement="below"
        onClose={onClose}
        items={[
          { label: 'Reply', icon: null, onClick: jest.fn() },
          {
            label: 'AI',
            icon: null,
            onClick: jest.fn(),
            submenu: {
              label: 'AI actions',
              rows: [
                {
                  key: 'translate',
                  label: 'Translate',
                  avatar: <svg data-testid="row-icon" aria-hidden="true" />,
                  onClick: jest.fn(),
                  submenu: {
                    label: 'Languages',
                    rows: [
                      { key: 'fr', label: 'French', onClick: onFrench },
                      { key: 'en', label: 'English', onClick: jest.fn() }
                    ]
                  }
                },
                { key: 'ask', label: 'Ask assistant', onClick: jest.fn() }
              ]
            }
          }
        ]}
      />
    )
  }

  /** The menu open down to the row « Translate », the keyboard on it. */
  const openAi = async (): Promise<HTMLElement> => {
    const ai = screen.getByRole('menuitem', { name: 'AI' })
    ai.focus()
    fireEvent.keyDown(ai, { key: 'ArrowRight' })
    const translate = await screen.findByRole('menuitem', { name: 'Translate' })
    await waitFor(() => {
      expect(document.activeElement).toBe(translate)
    })
    return translate
  }

  it('keeps its languages away until the row is opened', async () => {
    renderNested()
    await openAi()

    expect(screen.queryByRole('menuitem', { name: 'French' })).toBeNull()
  })

  it('opens its own submenu on a press, the keyboard on its first row', async () => {
    const onClose = jest.fn()
    renderNested(onClose)
    const translate = await openAi()

    fireEvent.click(translate)

    const french = await screen.findByRole('menuitem', { name: 'French' })
    await waitFor(() => {
      expect(document.activeElement).toBe(french)
    })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('opens its own submenu on arrow right, the keyboard on its first row', async () => {
    renderNested()
    const translate = await openAi()

    fireEvent.keyDown(translate, { key: 'ArrowRight' })

    const french = await screen.findByRole('menuitem', { name: 'French' })
    await waitFor(() => {
      expect(document.activeElement).toBe(french)
    })
  })

  it('arrow left goes back one level only: the languages close, the AI rows stay', async () => {
    const onClose = jest.fn()
    renderNested(onClose)
    const translate = await openAi()
    fireEvent.keyDown(translate, { key: 'ArrowRight' })
    const french = await screen.findByRole('menuitem', { name: 'French' })

    fireEvent.keyDown(french, { key: 'ArrowLeft' })

    await waitFor(() => {
      expect(screen.queryByRole('menuitem', { name: 'French' })).toBeNull()
    })
    expect(screen.getByRole('menuitem', { name: 'Ask assistant' })).toBeTruthy()
    await waitFor(() => {
      expect(document.activeElement).toBe(translate)
    })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('Escape goes back one level only: the languages close, the AI rows and the menu stay', async () => {
    const onClose = jest.fn()
    renderNested(onClose)
    const translate = await openAi()
    fireEvent.keyDown(translate, { key: 'ArrowRight' })
    const french = await screen.findByRole('menuitem', { name: 'French' })

    fireEvent.keyDown(french, { key: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByRole('menuitem', { name: 'French' })).toBeNull()
    })
    expect(screen.getByRole('menuitem', { name: 'Translate' })).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: 'Reply' })).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('a second Escape closes the AI rows, the menu still stays', async () => {
    const onClose = jest.fn()
    renderNested(onClose)
    const translate = await openAi()
    fireEvent.keyDown(translate, { key: 'ArrowRight' })
    fireEvent.keyDown(await screen.findByRole('menuitem', { name: 'French' }), {
      key: 'Escape'
    })
    await waitFor(() => {
      expect(screen.queryByRole('menuitem', { name: 'French' })).toBeNull()
    })

    fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Translate' }), {
      key: 'Escape'
    })

    await waitFor(() => {
      expect(screen.queryByRole('menuitem', { name: 'Translate' })).toBeNull()
    })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('picking a nested row runs it and closes the whole menu', async () => {
    const onClose = jest.fn()
    const onFrench = jest.fn()
    renderNested(onClose, onFrench)
    const translate = await openAi()
    fireEvent.keyDown(translate, { key: 'ArrowRight' })

    fireEvent.click(await screen.findByRole('menuitem', { name: 'French' }))

    expect(onFrench).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalled()
  })

  it('a row without a submenu still runs and closes the menu at once', async () => {
    const onClose = jest.fn()
    renderNested(onClose)
    await openAi()

    fireEvent.click(screen.getByRole('menuitem', { name: 'Ask assistant' }))

    expect(onClose).toHaveBeenCalled()
  })

  it('draws the icon of a row with a submenu', async () => {
    renderNested()
    await openAi()

    expect(
      within(screen.getByRole('menuitem', { name: 'Translate' })).getByTestId(
        'row-icon'
      )
    ).toBeTruthy()
  })
})
