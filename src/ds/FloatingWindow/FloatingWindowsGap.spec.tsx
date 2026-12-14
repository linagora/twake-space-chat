/** @jest-environment jsdom */
// The folded tabs of the thread windows (D692) sit over the bottom of every
// screen: the reactions and the « seen by » of the last message hid under
// them. Whatever scrolls under the windows gets, at the end of its scroll,
// the room between its bottom and the top of the tabs, only while a window is
// there (Clément, 2026-11-23, option C). Not a scroller of an overlay, of a
// thread window, or one beside the windows.
import { act, fireEvent, screen, within } from '@testing-library/react'
import { createRef, type ReactElement } from 'react'

import { Dialog, DialogContent, Popover } from '@linagora/twake-mui'

import { resolvePx } from '@/test/cssPx'
import { renderWithTheme, themed } from '@/test/renderWithTheme'
import { setShellViewport } from '@/test/shellViewport'

import { FloatingWindow, FloatingWindowStack } from './FloatingWindow'
import { ChatShell } from '../ChatShell/ChatShell'
import { DetailPage } from '../DetailPage/DetailPage'
import { Stack } from '../Stack/Stack'
import { Timeline, type TimelineProps } from '../Timeline/Timeline'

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

/** The tab while it arrives: 16 px lower than where it stays. */
const lower = (box: Box): Box => ({
  ...box,
  top: box.top + 16,
  bottom: box.bottom + 16
})

function arrivedWindow(id: string): Element {
  const found = document.querySelector(`[data-thread-id="${id}"]`)
  if (!found) throw new Error('no window')
  return found
}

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
    (sum, gap) => sum + resolvePx(gap, getComputedStyle(gap).height),
    0
  )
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

  it('measures the tab where it ends up once the window has finished arriving', async () => {
    // While it arrives, the tab is drawn 16 px too low
    layOut([
      ...windowBoxes('a', lower(FOLDED), lower(FOLDED)),
      ['[data-testid="conversation"]', CONVERSATION]
    ])
    renderWithTheme(
      <>
        {conversation()}
        <FloatingWindowStack>{foldedWindow()}</FloatingWindowStack>
      </>
    )
    await settle()

    layOut([...folded(), ['[data-testid="conversation"]', CONVERSATION]])
    fireEvent.animationEnd(arrivedWindow('a'))
    await settle()

    expect(roomAtEnd(screen.getByTestId('conversation'))).toBe(UNDER_FOLDED)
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

// An open thread window covered the « @ » and « Jump to latest » buttons: a
// button that has the keyboard must not be hidden (WCAG 2.4.11)
describe('the round buttons of the conversation and the open windows', () => {
  /** An open window over the right end of the conversation. */
  const COVERING: Box = { top: 300, bottom: 748, left: 912, right: 1264 }
  /** A second one, left of it. */
  const SECOND: Box = { top: 300, bottom: 748, left: 544, right: 896 }
  /** Windows that leave no room left of them in the conversation. */
  const ACROSS: Box = { top: 300, bottom: 748, left: 380, right: 1264 }
  /** A round button, and its place with no window: 16 px from the edges. */
  const BUTTON = 48
  const AT_REST = {
    right: CONVERSATION.right - 16,
    bottom: CONVERSATION.bottom - 16,
    direction: 'column'
  }

  const covering = (id: string, box: Box): [string, Box][] =>
    windowBoxes(id, box, { ...box, bottom: box.top + 64 })

  const button = (label: string): NonNullable<TimelineProps['newBelow']> => ({
    label,
    count: 0,
    countLabel: '',
    onClick: jest.fn()
  })

  const page = (windows: ReactElement | null): ReactElement => (
    <>
      <Timeline
        label="Messages"
        scroller={createRef()}
        atBottom={{ current: false }}
        newBelow={button('Jump to latest')}
        mentionJump={{ ...button('Jump to mention'), count: 1 }}
      >
        <p>An older message</p>
      </Timeline>
      <FloatingWindowStack>{windows}</FloatingWindowStack>
    </>
  )

  /** Where the two buttons stand on screen: their box, and how they stack. */
  function buttons(): { right: number; bottom: number; direction: string } {
    const latest = screen.getByRole('button', { name: 'Jump to latest' })
    const mention = screen.getByRole('button', { name: /^Jump to mention/ })
    let box: HTMLElement | null = latest
    while (box && getComputedStyle(box).position !== 'absolute') {
      box = box.parentElement
    }
    if (!box?.contains(mention)) throw new Error('the buttons are not together')
    const style = getComputedStyle(box)
    const flow = /var\((--[\w-]+),\s*([\w-]+)\)/.exec(style.flexDirection)
    const set = flow
      ? getComputedStyle(box.parentElement ?? box)
          .getPropertyValue(flow[1] ?? '')
          .trim()
      : ''
    return {
      right: CONVERSATION.right - resolvePx(box, style.right),
      bottom: CONVERSATION.bottom - resolvePx(box, style.bottom),
      direction: flow ? set || (flow[2] ?? '') : style.flexDirection
    }
  }

  async function show(
    layout: [string, Box][],
    windows: ReactElement
  ): Promise<ReturnType<typeof renderWithTheme>> {
    layOut([...layout, ['[data-testid="timeline"]', CONVERSATION]])
    const view = renderWithTheme(page(windows))
    await settle()
    return view
  }

  it('moves them left of an open window that covers them', async () => {
    await show(covering('b', COVERING), threadWindow('b', false))

    const { right, direction } = buttons()

    expect(right).toBeLessThanOrEqual(COVERING.left)
    expect(right - BUTTON).toBeGreaterThanOrEqual(CONVERSATION.left)
    expect(direction).toBe('column')
  })

  it('moves them left of every open window in their way', async () => {
    await show(
      [...covering('b', COVERING), ...covering('c', SECOND)],
      <>
        {threadWindow('b', false)}
        {threadWindow('c', false)}
      </>
    )

    const { right } = buttons()

    expect(right).toBeLessThanOrEqual(SECOND.left)
    expect(right - BUTTON).toBeGreaterThanOrEqual(CONVERSATION.left)
  })

  it('puts them in a row above the windows when no room is left beside', async () => {
    await show(covering('b', ACROSS), threadWindow('b', false))

    const { right, bottom, direction } = buttons()

    expect(direction).toBe('row')
    expect(bottom).toBeLessThanOrEqual(ACROSS.top)
    // Still inside the conversation, at its right end
    expect(bottom - BUTTON).toBeGreaterThanOrEqual(CONVERSATION.top)
    expect(right).toBe(AT_REST.right)
  })

  it('leaves them at the right beside a window that does not cover them', async () => {
    await show(open(), threadWindow('b', false))

    expect(buttons()).toMatchObject({ right: AT_REST.right })
    expect(buttons().direction).toBe('column')
  })

  it('leaves them at the right above a folded tab', async () => {
    await show(folded(), foldedWindow())

    expect(buttons()).toEqual({
      ...AT_REST,
      bottom: AT_REST.bottom - UNDER_FOLDED
    })
  })

  it.each([
    ['left of a window', COVERING],
    ['in a row above it', ACROSS]
  ])(
    'puts them back once the windows are closed, from %s',
    async (_from, box) => {
      const { rerender } = await show(
        covering('b', box),
        threadWindow('b', false)
      )
      expect(buttons()).not.toEqual(AT_REST)

      rerender(themed(page(null)))
      await settle()

      expect(buttons()).toEqual(AT_REST)
    }
  )

  it.each(['docked', 'phone'] as const)(
    'never moves them aside for a window fixed over the screen (%s)',
    async viewport => {
      // Below 769 px a window takes the screen: nothing changes for them
      setShellViewport(viewport)
      const style = document.createElement('style')
      style.textContent = '[data-thread-id] { position: fixed !important; }'
      document.head.append(style)
      try {
        await show(covering('b', ACROSS), threadWindow('b', false))

        expect(buttons().right).toBe(AT_REST.right)
        expect(buttons().direction).toBe('column')
      } finally {
        style.remove()
      }
    }
  )
})

// D930: the composer floats over the conversation and the scroller runs to the
// bottom of the page. The gap is measured from the bottom of the page to the
// top of the tabs, so it already holds the composer: the composer height must
// not be reserved a second time, under the last message or for the round
// buttons (D785: the conversation ends just above the tabs, no higher).
describe('the room under the thread windows, with a composer that floats over the conversation', () => {
  const COMPOSER = 96
  const USUAL = 8
  const BUTTON_MARGIN = 16
  /** The tabs stand above the composer: 760 − 96 = 664 is the top of the composer. */
  const TAB: Box = { top: 600, bottom: 652, left: 1040, right: 1264 }
  /** From the bottom of the page to the top of the tab. */
  const TAB_FROM_BOTTOM = CONVERSATION.bottom - TAB.top
  /** An open window, its foot of 64 px standing above the composer. */
  const WIDE: Box = { top: 108, bottom: 652, left: 680, right: 1032 }
  const WIDE_HEADER: Box = { top: 108, bottom: 172, left: 680, right: 1032 }
  const WIDE_FROM_BOTTOM = CONVERSATION.bottom - (WIDE.bottom - 64)

  const tab = (): [string, Box][] => windowBoxes('a', TAB, TAB)
  const wide = (): [string, Box][] => windowBoxes('b', WIDE, WIDE_HEADER)

  const button = (): NonNullable<TimelineProps['newBelow']> => ({
    label: 'Jump to latest',
    count: 0,
    countLabel: '',
    onClick: jest.fn()
  })

  const page = (
    windows: ReactElement | null,
    { floats = true, height = COMPOSER } = {}
  ): ReactElement => (
    <div
      {...(floats ? { 'data-composer-floats': '' } : {})}
      style={{ '--composer-height': `${String(height)}px` } as never}
    >
      <Timeline
        label="Messages"
        scroller={createRef()}
        atBottom={{ current: false }}
        newBelow={button()}
      >
        <p>Last message, its reactions</p>
      </Timeline>
      <FloatingWindowStack>{windows}</FloatingWindowStack>
    </div>
  )

  /** Under the last message: the padding of the content and the shown gap. */
  function underLastMessage(): number {
    const log = screen.getByRole('log', { name: 'Messages' })
    const content = screen.getByText(
      'Last message, its reactions'
    ).parentElement
    if (!content) throw new Error('no content')
    return (
      resolvePx(content, getComputedStyle(content).paddingBottom) +
      shownGaps(log).reduce(
        (sum, gap) => sum + resolvePx(gap, getComputedStyle(gap).height),
        0
      )
    )
  }

  const buttonBottom = (): number =>
    bottomOf(screen.getByRole('button', { name: 'Jump to latest' }))

  async function show(
    layout: [string, Box][],
    windows: ReactElement | null,
    options?: { floats?: boolean; height?: number }
  ): Promise<ReturnType<typeof renderWithTheme>> {
    layOut([...layout, ['[data-testid="timeline"]', CONVERSATION]])
    const view = renderWithTheme(page(windows, options))
    await settle()
    return view
  }

  it('ends the last message just above a folded tab, the composer counted once', async () => {
    await show(tab(), foldedWindow())

    expect(underLastMessage()).toBe(TAB_FROM_BOTTOM + USUAL)
  })

  it('counts the foot of an open window as a tab, the composer counted once', async () => {
    await show(
      [...tab(), ...wide()],
      <>
        {foldedWindow()}
        {threadWindow('b', false)}
      </>
    )

    expect(underLastMessage()).toBe(WIDE_FROM_BOTTOM + USUAL)
  })

  it('keeps the height of the composer and 8 px under the last message with no window', async () => {
    await show([], null)

    expect(underLastMessage()).toBe(COMPOSER + USUAL)
  })

  it('goes back to the height of the composer once the windows are gone', async () => {
    const { rerender } = await show(tab(), foldedWindow())

    rerender(themed(page(null)))
    await settle()

    expect(underLastMessage()).toBe(COMPOSER + USUAL)
  })

  it('stands at the higher of the tabs and the composer when the composer grows, with no observer to tell it', async () => {
    const { rerender } = await show(tab(), foldedWindow())

    // Nothing is laid out again: only the height of the composer changes
    rerender(themed(page(foldedWindow(), { height: 200 })))
    await settle()

    expect(underLastMessage()).toBe(Math.max(TAB_FROM_BOTTOM, 200) + USUAL)
  })

  it('raises the round buttons 16 px above the tabs, not above the tabs plus the composer', async () => {
    await show(tab(), foldedWindow())

    expect(buttonBottom()).toBe(TAB_FROM_BOTTOM + BUTTON_MARGIN)
  })

  it('raises the round buttons 16 px above the composer with no window', async () => {
    await show([], null)

    expect(buttonBottom()).toBe(COMPOSER + BUTTON_MARGIN)
  })

  it('puts the round buttons in a row just above the windows, not a composer higher', async () => {
    const across: Box = { top: 300, bottom: 652, left: 380, right: 1264 }
    await show(
      windowBoxes('b', across, { ...across, bottom: across.top + 64 }),
      threadWindow('b', false)
    )

    // Where the lowest edge of the buttons stands on screen
    const edge = CONVERSATION.bottom - buttonBottom()
    expect(edge).toBeLessThanOrEqual(across.top)
    expect(edge).toBeGreaterThanOrEqual(across.top - 16)
  })

  it('ends the last message above the tab and the buttons above it once the window has arrived', async () => {
    await show(windowBoxes('a', lower(TAB), lower(TAB)), foldedWindow())

    layOut([...tab(), ['[data-testid="timeline"]', CONVERSATION]])
    fireEvent.animationEnd(arrivedWindow('a'))
    await settle()

    expect(underLastMessage()).toBe(TAB_FROM_BOTTOM + USUAL)
    expect(buttonBottom()).toBe(TAB_FROM_BOTTOM + BUTTON_MARGIN)
  })

  it('changes nothing where the composer does not float: room up to the tabs and 8 px', async () => {
    await show(tab(), foldedWindow(), { floats: false })

    expect(underLastMessage()).toBe(TAB_FROM_BOTTOM + USUAL)
    expect(buttonBottom()).toBe(TAB_FROM_BOTTOM + BUTTON_MARGIN)
  })

  it('changes nothing where the composer does not float, with no window', async () => {
    await show([], null, { floats: false })

    expect(underLastMessage()).toBe(USUAL)
    expect(buttonBottom()).toBe(BUTTON_MARGIN)
  })
})
