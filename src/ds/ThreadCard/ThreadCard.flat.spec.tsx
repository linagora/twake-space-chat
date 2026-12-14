/** @jest-environment jsdom */
// Need (Clément, 2026-12-07, accepted design UG1C3sNohy7E9KMyKpDzsh), « All on
// the left » only: under a message the thread is a button as wide as its
// content, at the edge of the text: no divider above it, no row edge to edge.
// It shows the faces, the count, and the time of the last reply (« Last reply
// 10 min ago »). On hover « View thread » and a chevron appear. Unread: a dot
// AND a bold label, said to screen readers as before. At least 32 px high.
// The name of the button stays the count (+ unread).
// Bubbles keep the full-width row with its divider (ThreadCard.spec.tsx).
//
// Props the implementation owes: `isFlat`, `lastReplyLabel`, `viewLabel`.
// Hooks: `data-testid="thread-unread-dot"`, `thread-view` (the hover words).
import { screen, within } from '@testing-library/react'
import { type ReactNode } from 'react'

import { declared } from '@/test/cssRules'
import { renderWithTheme } from '@/test/renderWithTheme'
import {
  DESKTOP,
  PHONE,
  rulesFor,
  type Screen,
  valueOf
} from '@/test/touchScreen'

import { ThreadCard, type ThreadCardProps } from './ThreadCard'

const faces = (names: readonly string[]): ReactNode[] =>
  names.map(name => <span key={name}>{name}</span>)

function renderCard(props: Partial<ThreadCardProps> = {}): jest.Mock {
  const onClick = jest.fn()
  renderWithTheme(
    <ThreadCard
      countLabel="3 comments"
      avatars={faces(['Ana', 'Ben'])}
      isUnread={false}
      isFlat
      lastReplyLabel="Last reply 10 min ago"
      viewLabel="View thread"
      onClick={onClick}
      {...props}
    />
  )
  return onClick
}

const button = (): HTMLElement =>
  screen.getByRole('button', { name: /3 comments/ })
const px = (value: string): number => parseFloat(value) || 0

describe('ThreadCard in a flat row (All on the left)', () => {
  it('has no divider above it', () => {
    renderCard()
    // jsdom keeps the shorthand whole: « 1px solid … » today
    expect(getComputedStyle(button()).borderTop).not.toMatch(/\d+px solid/)
  })

  it('is as wide as its content, not edge to edge', () => {
    renderCard()
    const style = getComputedStyle(button())
    expect(style.width).not.toBe('100%')
    expect(style.display).not.toBe('flex')
  })

  it('is at least 32 px high', () => {
    renderCard()
    const style = getComputedStyle(button())
    expect(
      Math.max(px(style.minHeight), px(style.height))
    ).toBeGreaterThanOrEqual(32)
  })

  it('keeps its name to the count: the faces and the time are not read in it', () => {
    renderCard()
    expect(screen.getByRole('button', { name: '3 comments' })).toBeTruthy()
  })

  it('shows the time of the last reply', () => {
    renderCard()
    expect(within(button()).getByText('Last reply 10 min ago')).toBeTruthy()
  })

  it('shows no time without a last reply', () => {
    renderCard({ lastReplyLabel: undefined })
    expect(button().textContent).not.toMatch(/Last reply/)
  })

  it('shows « View thread » inside the button, hidden from screen readers', () => {
    renderCard()
    const view = within(button()).getByText(/^View thread/)
    expect(view.closest('[aria-hidden="true"]')).not.toBeNull()
  })

  it('keeps the thread icon, hidden from screen readers, between the faces and the count', () => {
    renderCard()
    const icon = within(button()).getByTestId('thread-icon')
    expect(icon.getAttribute('aria-hidden')).toBe('true')
    const faces = within(button()).getAllByTestId('thread-replier')
    const face = faces[faces.length - 1]
    if (!face) throw new Error('no face')
    const count = within(button()).getByText('3 comments')
    expect(
      face.compareDocumentPosition(icon) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(
      icon.compareDocumentPosition(count) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it('shows the faces in the order given', () => {
    renderCard()
    expect(within(button()).getAllByTestId('thread-replier')).toHaveLength(2)
  })

  describe('unread', () => {
    it('shows a dot, a bold label, and says how many are unread', () => {
      renderCard({ isUnread: true, unreadLabel: '2 unread messages' })
      expect(
        screen.getByRole('button', { name: /3 comments.*2 unread messages/ })
      ).toBeTruthy()
      expect(within(button()).getByTestId('thread-unread-dot')).toBeTruthy()
      expect(
        Number(
          getComputedStyle(within(button()).getByText('3 comments')).fontWeight
        )
      ).toBeGreaterThanOrEqual(600)
    })

    it('shows neither the dot nor the bold when read', () => {
      renderCard()
      expect(screen.queryByTestId('thread-unread-dot')).toBeNull()
      expect(
        Number(
          getComputedStyle(within(button()).getByText('3 comments')).fontWeight
        )
      ).toBeLessThan(600)
    })
  })
})

// Need (Clément, 2026-12-14): on a phone (below the md breakpoint, 769 px) the
// thread button wraps on two lines; « Last reply <when> » stays hidden there so
// that faces, icon, count, resolved mark and dot stay on one line. From 769 px
// up nothing changes. jsdom lays nothing out: the style rules are read.
interface Where {
  screen?: Screen
  state?: string | null
}
const lastReply = (): HTMLElement =>
  within(button()).getByText('Last reply 10 min ago')
const viewWords = (): HTMLElement => screen.getByTestId('thread-view')
// Hidden = no box (display none) or invisible (visibility hidden), on the
// element or on a box around it inside the button.
function isHidden(element: HTMLElement, where: Where = {}): boolean {
  for (let at: HTMLElement | null = element; at && at !== button();) {
    if (
      valueOf(at, 'display', where) === 'none' ||
      visibilityOf(at, where) === 'hidden'
    )
      return true
    at = at.parentElement
  }
  return false
}
// MUI marks the button this way when the keyboard focuses it
const focusByKeyboard = (): void => {
  button().classList.add('Mui-focusVisible')
}
// The `visibility` a text has: a rule of the hover or the focus out-ranks the
// own rule of the text (more specific), whatever its place in the sheet, which
// `valueOf` does not know; those rules are read first.
function visibilityOf(element: HTMLElement, where: Where = {}): string | null {
  const states = rulesFor(element, where)
    .filter(rule => /:hover|focusVisible/.test(rule.selectorText))
    .map(rule => declared(rule, 'visibility'))
    .filter((value): value is string => value !== null)
  return states.at(-1) ?? valueOf(element, 'visibility', where)
}
const at = (column: number): Screen => ({ ...DESKTOP, column })

describe('ThreadCard in a flat row on a phone', () => {
  it('hides the time of the last reply below the md breakpoint', () => {
    renderCard()
    expect(isHidden(lastReply(), { screen: PHONE })).toBe(true)
  })

  it('still shows the time of the last reply from 769 px up', () => {
    renderCard()
    expect(isHidden(lastReply(), { screen: DESKTOP })).toBe(false)
    expect(
      isHidden(lastReply(), { screen: { width: 769, pointer: 'fine' } })
    ).toBe(false)
  })

  it('never wraps the count', () => {
    renderCard({ countLabel: '1 comment' })
    expect(getComputedStyle(screen.getByText('1 comment')).whiteSpace).toBe(
      'nowrap'
    )
  })
})

// Need (Clément, 2026-12-14): the flat thread button must not change size on
// hover or keyboard focus. « View thread › » takes the place of « Last reply »,
// in the same spot: one cell holds both texts stacked, so it is as big as the
// larger one at all times; hover and focus only swap which one is seen.
describe('ThreadCard in a flat row: the hover words take the place of the time', () => {
  const hint = (): HTMLElement => screen.getByTestId('thread-hint')
  const desktop = { screen: DESKTOP }
  const gridAreaOf = (element: HTMLElement): string | null =>
    valueOf(element, 'grid-area', desktop)

  it('holds the time and the words in one cell, on the same spot', () => {
    renderCard()
    expect(hint().contains(lastReply())).toBe(true)
    expect(hint().contains(viewWords())).toBe(true)
    expect(valueOf(hint(), 'display', desktop)).toBe('inline-grid')
    expect(gridAreaOf(lastReply())).not.toBeNull()
    expect(gridAreaOf(viewWords())).toBe(gridAreaOf(lastReply()))
  })

  it('at rest shows the time and keeps the words invisible', () => {
    renderCard()
    expect(isHidden(lastReply(), desktop)).toBe(false)
    expect(visibilityOf(viewWords(), desktop)).toBe('hidden')
  })

  it('on hover shows the words in place of the time', () => {
    renderCard()
    const hover = { ...desktop, state: ':hover' }
    expect(visibilityOf(viewWords(), hover)).toBe('visible')
    expect(visibilityOf(lastReply(), hover)).toBe('hidden')
  })

  it('on keyboard focus shows the words in place of the time', () => {
    renderCard()
    focusByKeyboard()
    expect(visibilityOf(viewWords(), desktop)).toBe('visible')
    expect(visibilityOf(lastReply(), desktop)).toBe('hidden')
  })

  it('never removes either text from the layout to swap them', () => {
    renderCard()
    focusByKeyboard()
    for (const state of [null, ':hover'])
      for (const element of [lastReply(), viewWords()])
        expect(valueOf(element, 'display', { ...desktop, state })).not.toBe(
          'none'
        )
  })

  it('shows the words on hover even without a time of the last reply', () => {
    renderCard({ lastReplyLabel: undefined })
    expect(visibilityOf(viewWords(), { ...desktop, state: ':hover' })).toBe(
      'visible'
    )
  })

  // Need (Clément, 2026-12-14, real Chrome): in a column of 560 px or less the
  // button grew and wrapped on hover: the whole cell is gone there, at rest,
  // on hover and on keyboard focus; a wider column keeps it.
  it('has no cell in a column of 560 px or less: at rest, on hover, on focus', () => {
    renderCard()
    for (const column of [320, 370, 560]) {
      expect(valueOf(hint(), 'display', { screen: at(column) })).toBe('none')
      expect(
        valueOf(hint(), 'display', { screen: at(column), state: ':hover' })
      ).toBe('none')
    }
    focusByKeyboard()
    for (const column of [320, 370, 560])
      expect(valueOf(hint(), 'display', { screen: at(column) })).toBe('none')
  })

  it('keeps the cell in a column wider than 560 px', () => {
    renderCard()
    expect(valueOf(hint(), 'display', { screen: at(561) })).not.toBe('none')
  })

  it('keeps the words out of the name of the button', () => {
    renderCard()
    expect(viewWords().closest('[aria-hidden="true"]')).not.toBeNull()
    expect(lastReply().closest('[aria-hidden="true"]')).not.toBeNull()
    expect(screen.getByRole('button', { name: '3 comments' })).toBeTruthy()
  })
})

describe('ThreadCard with bubbles', () => {
  it('keeps the row edge to edge with its divider, and no flat words', () => {
    renderCard({ isFlat: false })
    const style = getComputedStyle(button())
    expect(style.width).toBe('100%')
    expect(style.borderTop).toMatch(/1px solid/)
    expect(screen.getByTestId('thread-icon')).toBeTruthy()
    expect(button().textContent).not.toMatch(/Last reply|View thread/)
  })
})
