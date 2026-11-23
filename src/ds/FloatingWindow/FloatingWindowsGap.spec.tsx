/** @jest-environment jsdom */
// The folded tabs of the thread windows (D692) sit over the bottom of every
// screen: the reactions and the « seen by » of the last message hid under
// them. Whatever scrolls under the windows gets, at the end of its scroll,
// the room between its bottom and the top of the tabs, only while a window is
// there (Clément, 2026-11-23, option C). Not a scroller of an overlay, of a
// thread window, or one beside the windows.
import { act, screen, within } from '@testing-library/react'
import { createRef, type ReactElement } from 'react'

import { Dialog, DialogContent, Popover } from '@linagora/twake-mui'

import { px } from '@/test/cssPx'
import { renderWithTheme, themed } from '@/test/renderWithTheme'
import { setShellViewport } from '@/test/shellViewport'

import { FloatingWindow, FloatingWindowStack } from './FloatingWindow'
import { ChatShell } from '../ChatShell/ChatShell'
import { DetailPage } from '../DetailPage/DetailPage'
import { Stack } from '../Stack/Stack'
import { Timeline } from '../Timeline/Timeline'

// ---- A screen of 1280 × 800, laid out by hand: jsdom lays nothing out ----

interface Box {
  top: number
  bottom: number
  left: number
  right: number
}

/** The conversation: from under the app bar to the bottom, right of the list. */
const CONVERSATION: Box = { top: 64, bottom: 760, left: 360, right: 1280 }
/** A folded tab bottom right: 52 px high, its header. */
const FOLDED: Box = { top: 696, bottom: 748, left: 1040, right: 1264 }
/** An open window to its left, its header 64 px high. */
const OPEN: Box = { top: 108, bottom: 748, left: 680, right: 1032 }
const OPEN_HEADER: Box = { top: 108, bottom: 172, left: 680, right: 1032 }
/** The conversation keeps 760 − 696 px under the folded tab. */
const UNDER_FOLDED = 64
/** With the open window, its foot is the highest: 748 − 64 = 684. */
const UNDER_OPEN = 760 - 684

const WINDOW = '[role="dialog"][aria-modal="false"]'

let boxes: [string, Box][] = []

function rectOf(element: Element): Box | undefined {
  const found = boxes.find(([selector]) => element.matches(selector))
  if (found) return found[1]
  // The stack of the windows covers what its windows cover
  const windows = [...element.children]
    .filter(child => child.matches(WINDOW))
    .map(rectOf)
    .filter((box): box is Box => box !== undefined)
  if (windows.length === 0) return undefined
  return {
    top: Math.min(...windows.map(box => box.top)),
    bottom: Math.max(...windows.map(box => box.bottom)),
    left: Math.min(...windows.map(box => box.left)),
    right: Math.max(...windows.map(box => box.right))
  }
}

/** Where each element is on screen, by selector; elsewhere a box of 0. */
function layOut(layout: [string, Box][]): void {
  boxes = layout
}

function windowBoxes(id: string, box: Box, header: Box): [string, Box][] {
  return [
    [`[data-thread-id="${id}"] > :first-child`, header],
    [`[data-thread-id="${id}"]`, box]
  ]
}

const folded = (id = 'a'): [string, Box][] => windowBoxes(id, FOLDED, FOLDED)
const open = (id = 'b'): [string, Box][] => windowBoxes(id, OPEN, OPEN_HEADER)

function threadWindow(
  id: string,
  isMinimized: boolean,
  children: ReactElement = <p>Replies</p>
): ReactElement {
  return (
    <FloatingWindow
      key={id}
      label="Thread"
      isMinimized={isMinimized}
      data-thread-id={id}
      header={<div>Thread {id}</div>}
    >
      {children}
    </FloatingWindow>
  )
}

const foldedWindow = (): ReactElement => threadWindow('a', true)

// ---- What the user sees at the end of a scroller ----

const GAP = 'floating-windows-gap'

function isDisplayed(element: Element): boolean {
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (getComputedStyle(node).display === 'none') return false
  }
  return true
}

/** The spacers shown at the end of what scrolls in `container`. */
function shownGaps(container: HTMLElement): HTMLElement[] {
  return within(container).queryAllByTestId(GAP).filter(isDisplayed)
}

/** The room added at the end of the scroll of `container`, in px. */
function roomAtEnd(container: HTMLElement): number {
  return shownGaps(container).reduce(
    (sum, gap) => sum + (px(getComputedStyle(gap).height) || 0),
    0
  )
}

/** A CSS length with `var()` and `calc(a + b)`, read on `element`, in px. */
function resolvePx(element: Element, value: string): number {
  const resolved = value.replace(
    /var\((--[\w-]+)\s*(?:,\s*([^)]+))?\)/g,
    (_match, name: string, fallback?: string) => {
      for (
        let node: Element | null = element;
        node;
        node = node.parentElement
      ) {
        const found = getComputedStyle(node).getPropertyValue(name).trim()
        if (found) return found
      }
      return fallback ?? '0px'
    }
  )
  return resolved
    .replace(/^calc\(|\)$/g, '')
    .split('+')
    .reduce((sum, part) => sum + (px(part.trim()) || 0), 0)
}

/** How far the button stands from the bottom of the box it is placed in. */
function bottomOf(button: HTMLElement): number {
  for (let node: HTMLElement | null = button; node; node = node.parentElement) {
    const style = getComputedStyle(node)
    if (style.position === 'absolute' || style.position === 'fixed') {
      return resolvePx(node, style.bottom)
    }
  }
  throw new Error('the button is not placed')
}

/** The mutations and effects of the page settle. */
async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve()
  })
}

function conversation(): ReactElement {
  return (
    <Stack scroll data-testid="conversation">
      <p>Last message, its reactions</p>
    </Stack>
  )
}

beforeAll(() => {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: 1280
  })
  Object.defineProperty(window, 'innerHeight', {
    configurable: true,
    value: 800
  })
  // jsdom has none; the Timeline observes its content
  globalThis.ResizeObserver = class {
    observe = jest.fn()
    unobserve = jest.fn()
    disconnect = jest.fn()
  }
})

beforeEach(() => {
  setShellViewport('docked')
  jest
    .spyOn(Element.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: Element) {
      const box = rectOf(this) ?? { top: 0, bottom: 0, left: 0, right: 0 }
      return {
        ...box,
        x: box.left,
        y: box.top,
        width: box.right - box.left,
        height: box.bottom - box.top,
        toJSON: () => box
      }
    })
})

afterEach(() => {
  jest.restoreAllMocks()
  boxes = []
})

describe('the room under the thread windows, with a window', () => {
  it('gives a scrolling page under a folded tab the room up to the top of the tab', async () => {
    layOut([...folded(), ['[data-testid="conversation"]', CONVERSATION]])
    renderWithTheme(
      <>
        {conversation()}
        <FloatingWindowStack>{foldedWindow()}</FloatingWindowStack>
      </>
    )
    await settle()

    expect(roomAtEnd(screen.getByTestId('conversation'))).toBe(UNDER_FOLDED)
  })

  it('counts an open window as a tab at its foot: the highest tab decides', async () => {
    layOut([
      ...folded(),
      ...open(),
      ['[data-testid="conversation"]', CONVERSATION]
    ])
    renderWithTheme(
      <>
        {conversation()}
        <FloatingWindowStack>
          {foldedWindow()}
          {threadWindow('b', false)}
        </FloatingWindowStack>
      </>
    )
    await settle()

    expect(roomAtEnd(screen.getByTestId('conversation'))).toBe(UNDER_OPEN)
  })

  it('gives the room as soon as a window arrives on a page already shown', async () => {
    layOut([...folded(), ['[data-testid="conversation"]', CONVERSATION]])
    const { rerender } = renderWithTheme(
      <>
        {conversation()}
        <FloatingWindowStack>{null}</FloatingWindowStack>
      </>
    )
    await settle()

    rerender(
      themed(
        <>
          {conversation()}
          <FloatingWindowStack>{foldedWindow()}</FloatingWindowStack>
        </>
      )
    )
    await settle()

    expect(roomAtEnd(screen.getByTestId('conversation'))).toBe(UNDER_FOLDED)
  })

  it('gives nothing to a page whose bottom stays above the tabs', async () => {
    layOut([
      ...folded(),
      ['[data-testid="conversation"]', { ...CONVERSATION, bottom: 600 }]
    ])
    renderWithTheme(
      <>
        {conversation()}
        <FloatingWindowStack>{foldedWindow()}</FloatingWindowStack>
      </>
    )
    await settle()

    expect(shownGaps(screen.getByTestId('conversation'))).toHaveLength(0)
  })
  it('lowers the room once the open window is folded into a tab', async () => {
    layOut([
      // Folded, the window shrinks to its header, a tab at the same foot
      [
        '[data-thread-id="b"][data-minimized="true"]',
        { ...OPEN_HEADER, top: FOLDED.top, bottom: FOLDED.bottom }
      ],
      [
        '[data-thread-id="b"][data-minimized="true"] > :first-child',
        { ...OPEN_HEADER, top: FOLDED.top, bottom: FOLDED.bottom }
      ],
      ...folded(),
      ...open(),
      ['[data-testid="conversation"]', CONVERSATION]
    ])
    const page = (isFolded: boolean): ReactElement => (
      <>
        {conversation()}
        <FloatingWindowStack>
          {foldedWindow()}
          {threadWindow('b', isFolded, <p>Replies of b</p>)}
        </FloatingWindowStack>
      </>
    )
    const { rerender } = renderWithTheme(page(false))
    await settle()
    expect(roomAtEnd(screen.getByTestId('conversation'))).toBe(UNDER_OPEN)

    rerender(themed(page(true)))
    await settle()

    expect(isDisplayed(screen.getByText('Replies of b'))).toBe(false)
    expect(roomAtEnd(screen.getByTestId('conversation'))).toBe(UNDER_FOLDED)
  })

  it('gives a page whose bottom passes the top of the tabs by 1 px that 1 px', async () => {
    layOut([
      ...folded(),
      [
        '[data-testid="conversation"]',
        { ...CONVERSATION, bottom: FOLDED.top + 1 }
      ]
    ])
    renderWithTheme(
      <>
        {conversation()}
        <FloatingWindowStack>{foldedWindow()}</FloatingWindowStack>
      </>
    )
    await settle()

    expect(roomAtEnd(screen.getByTestId('conversation'))).toBe(1)
  })
})

describe('the room under the thread windows, without a window', () => {
  it('adds no space at the end of a page when no window is open', async () => {
    layOut([...folded(), ['[data-testid="conversation"]', CONVERSATION]])
    renderWithTheme(
      <>
        {/* A gap between the rows: an empty box shown last would add one */}
        <Stack scroll gap={2} data-testid="conversation">
          <p>First row</p>
          <p>Last row</p>
        </Stack>
        <FloatingWindowStack>{null}</FloatingWindowStack>
      </>
    )
    await settle()

    expect(shownGaps(screen.getByTestId('conversation'))).toHaveLength(0)
  })

  it('takes the room back when the last window closes', async () => {
    layOut([...folded(), ['[data-testid="conversation"]', CONVERSATION]])
    const { rerender } = renderWithTheme(
      <>
        {conversation()}
        <FloatingWindowStack>{foldedWindow()}</FloatingWindowStack>
      </>
    )
    await settle()
    expect(roomAtEnd(screen.getByTestId('conversation'))).toBe(UNDER_FOLDED)

    rerender(
      themed(
        <>
          {conversation()}
          <FloatingWindowStack>{null}</FloatingWindowStack>
        </>
      )
    )
    await settle()

    expect(shownGaps(screen.getByTestId('conversation'))).toHaveLength(0)
  })
  it('takes the room back, and lowers « jump to latest », when the windows leave the screen while the conversation stays', async () => {
    layOut([...folded(), ['[data-testid="timeline"]', CONVERSATION]])
    const page = (withWindows: boolean): ReactElement => (
      <>
        <Timeline
          label="Messages"
          scroller={createRef()}
          atBottom={{ current: false }}
          newBelow={{
            label: 'Jump to latest',
            count: 0,
            countLabel: '',
            onClick: jest.fn()
          }}
        >
          <p>An older message</p>
        </Timeline>
        {withWindows && (
          <FloatingWindowStack>{foldedWindow()}</FloatingWindowStack>
        )}
      </>
    )
    const { rerender } = renderWithTheme(page(true))
    await settle()
    const raised = bottomOf(
      screen.getByRole('button', { name: 'Jump to latest' })
    )
    expect(roomAtEnd(screen.getByRole('log', { name: 'Messages' }))).toBe(
      UNDER_FOLDED
    )

    rerender(themed(page(false)))
    await settle()

    expect(
      shownGaps(screen.getByRole('log', { name: 'Messages' }))
    ).toHaveLength(0)
    expect(
      raised - bottomOf(screen.getByRole('button', { name: 'Jump to latest' }))
    ).toBe(UNDER_FOLDED)
  })
  it('takes back a room of 1 px too when the last window closes', async () => {
    layOut([
      ...folded(),
      [
        '[data-testid="conversation"]',
        { ...CONVERSATION, bottom: FOLDED.top + 1 }
      ]
    ])
    const page = (windows: ReactElement | null): ReactElement => (
      <>
        {conversation()}
        <FloatingWindowStack>{windows}</FloatingWindowStack>
      </>
    )
    const { rerender } = renderWithTheme(page(foldedWindow()))
    await settle()
    expect(roomAtEnd(screen.getByTestId('conversation'))).toBe(1)

    rerender(themed(page(null)))
    await settle()

    expect(shownGaps(screen.getByTestId('conversation'))).toHaveLength(0)
  })
})

describe('the room under the thread windows, on every screen', () => {
  it('gives the conversation the room at the end of its messages', async () => {
    layOut([...folded(), ['[data-testid="timeline"]', CONVERSATION]])
    renderWithTheme(
      <>
        <Timeline
          label="Messages"
          scroller={createRef()}
          atBottom={{ current: true }}
        >
          <p>Last message, its reactions</p>
        </Timeline>
        <FloatingWindowStack>{foldedWindow()}</FloatingWindowStack>
      </>
    )
    await settle()

    expect(roomAtEnd(screen.getByRole('log', { name: 'Messages' }))).toBe(
      UNDER_FOLDED
    )
  })

  it('raises the « jump to latest » button of the conversation above the tabs, and lowers it once they are gone', async () => {
    layOut([...folded(), ['[data-testid="timeline"]', CONVERSATION]])
    const page = (windows: ReactElement | null): ReactElement => (
      <>
        <Timeline
          label="Messages"
          scroller={createRef()}
          atBottom={{ current: false }}
          newBelow={{
            label: 'Jump to latest',
            count: 0,
            countLabel: '',
            onClick: jest.fn()
          }}
        >
          <p>An older message</p>
        </Timeline>
        <FloatingWindowStack>{windows}</FloatingWindowStack>
      </>
    )
    const { rerender } = renderWithTheme(page(foldedWindow()))
    await settle()
    const raised = bottomOf(
      screen.getByRole('button', { name: 'Jump to latest' })
    )

    rerender(themed(page(null)))
    await settle()
    const lowered = bottomOf(
      screen.getByRole('button', { name: 'Jump to latest' })
    )

    expect(raised - lowered).toBe(UNDER_FOLDED)
  })

  it('gives the side pane (room info) the room at its end', async () => {
    layOut([
      ...folded(),
      ['[role="complementary"]', { ...CONVERSATION, left: 920 }]
    ])
    renderWithTheme(
      <>
        <ChatShell
          labels={{
            start: 'Conversations',
            main: 'Conversation',
            end: 'Details'
          }}
          main={<p>Messages</p>}
          end={<p>Members</p>}
        />
        <FloatingWindowStack>{foldedWindow()}</FloatingWindowStack>
      </>
    )
    await settle()

    expect(
      roomAtEnd(screen.getByRole('complementary', { name: 'Details' }))
    ).toBe(UNDER_FOLDED)
  })

  it('gives a detail page in the side pane the room once, not once per scroller', async () => {
    layOut([
      ...folded(),
      ['[role="complementary"]', { ...CONVERSATION, left: 920 }]
    ])
    renderWithTheme(
      <>
        <ChatShell
          labels={{
            start: 'Conversations',
            main: 'Conversation',
            end: 'Details'
          }}
          main={<p>Messages</p>}
          end={
            <DetailPage header={<h2>Room info</h2>} isInScroller>
              <p>Members</p>
            </DetailPage>
          }
        />
        <FloatingWindowStack>{foldedWindow()}</FloatingWindowStack>
      </>
    )
    await settle()

    expect(
      roomAtEnd(screen.getByRole('complementary', { name: 'Details' }))
    ).toBe(UNDER_FOLDED)
  })

  it('gives a detail page that scrolls itself, in place of the conversation, the room at its end', async () => {
    layOut([
      ...folded(),
      ['[data-testid="detail"] > :last-child', CONVERSATION]
    ])
    renderWithTheme(
      <>
        <DetailPage header={<h2>Room info</h2>} data-testid="detail">
          <p>Members</p>
        </DetailPage>
        <FloatingWindowStack>{foldedWindow()}</FloatingWindowStack>
      </>
    )
    await settle()

    expect(roomAtEnd(screen.getByTestId('detail'))).toBe(UNDER_FOLDED)
  })
})

describe('the room under the thread windows, not for what is not under them', () => {
  it('gives nothing to a list beside the windows, the room list on a wide screen', async () => {
    layOut([
      ...folded(),
      ['[data-testid="conversation"]', CONVERSATION],
      ['[data-testid="room-list"]', { ...CONVERSATION, left: 0, right: 360 }]
    ])
    renderWithTheme(
      <>
        <Stack scroll data-testid="room-list">
          <p>Rooms</p>
        </Stack>
        {conversation()}
        <FloatingWindowStack>{foldedWindow()}</FloatingWindowStack>
      </>
    )
    await settle()

    expect(roomAtEnd(screen.getByTestId('conversation'))).toBe(UNDER_FOLDED)
    expect(shownGaps(screen.getByTestId('room-list'))).toHaveLength(0)
  })

  it('gives nothing to the conversation of a thread window itself', async () => {
    layOut([
      ...folded(),
      ...open(),
      ['[data-testid="conversation"]', CONVERSATION],
      // The replies end under the foot of their own window
      ['[data-testid="timeline"]', { ...OPEN_HEADER, top: 172, bottom: 740 }]
    ])
    renderWithTheme(
      <>
        {conversation()}
        <FloatingWindowStack>
          {foldedWindow()}
          {threadWindow(
            'b',
            false,
            <Timeline
              label="Replies"
              scroller={createRef()}
              atBottom={{ current: true }}
            >
              <p>Last reply</p>
            </Timeline>
          )}
        </FloatingWindowStack>
      </>
    )
    await settle()

    expect(roomAtEnd(screen.getByTestId('conversation'))).toBe(UNDER_OPEN)
    expect(
      shownGaps(screen.getByRole('log', { name: 'Replies' }))
    ).toHaveLength(0)
  })

  it('gives nothing to what scrolls in a dialog', async () => {
    layOut([
      ...folded(),
      ['[data-testid="conversation"]', CONVERSATION],
      ['[data-testid="in-dialog"]', CONVERSATION]
    ])
    renderWithTheme(
      <>
        {conversation()}
        <Dialog open aria-label="Members">
          <DialogContent>
            <Stack scroll data-testid="in-dialog">
              <p>Alice</p>
            </Stack>
          </DialogContent>
        </Dialog>
        <FloatingWindowStack>{foldedWindow()}</FloatingWindowStack>
      </>
    )
    await settle()

    expect(roomAtEnd(screen.getByTestId('conversation'))).toBe(UNDER_FOLDED)
    expect(shownGaps(screen.getByTestId('in-dialog'))).toHaveLength(0)
  })

  it('gives nothing to what scrolls in a menu or a popover', async () => {
    layOut([
      ...folded(),
      ['[data-testid="conversation"]', CONVERSATION],
      ['[data-testid="in-popover"]', CONVERSATION]
    ])
    renderWithTheme(
      <>
        {conversation()}
        <Popover
          open
          anchorReference="anchorPosition"
          anchorPosition={{ top: 700, left: 1100 }}
        >
          <Stack scroll data-testid="in-popover">
            <p>👍 Alice</p>
          </Stack>
        </Popover>
        <FloatingWindowStack>{foldedWindow()}</FloatingWindowStack>
      </>
    )
    await settle()

    expect(roomAtEnd(screen.getByTestId('conversation'))).toBe(UNDER_FOLDED)
    expect(shownGaps(screen.getByTestId('in-popover'))).toHaveLength(0)
  })

  it('gives nothing to the side pane on a phone, a modal over the whole screen', async () => {
    setShellViewport('phone')
    layOut([
      ...folded(),
      ['[data-testid="conversation"]', CONVERSATION],
      [
        '[role="dialog"][aria-modal="true"]',
        { top: 0, bottom: 800, left: 0, right: 1280 }
      ]
    ])
    renderWithTheme(
      <>
        {conversation()}
        <ChatShell
          labels={{
            start: 'Conversations',
            main: 'Conversation',
            end: 'Details'
          }}
          narrowPane="end"
          main={<p>Messages</p>}
          end={<p>Members</p>}
        />
        <FloatingWindowStack>{foldedWindow()}</FloatingWindowStack>
      </>
    )
    await settle()

    expect(roomAtEnd(screen.getByTestId('conversation'))).toBe(UNDER_FOLDED)
    expect(
      shownGaps(screen.getByRole('dialog', { name: 'Details' }))
    ).toHaveLength(0)
  })
})
