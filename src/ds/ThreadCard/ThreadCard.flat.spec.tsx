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
import { DESKTOP, PHONE, rulesFor, valueOf } from '@/test/touchScreen'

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
    const view = within(button()).getByText('View thread')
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
// thread button wraps on two lines; « Last reply <when> » goes there so that
// faces, icon, count, resolved mark and dot stay on one line. From 769 px up
// nothing changes. jsdom lays nothing out: the style rules are read.
describe('ThreadCard in a flat row on a phone', () => {
  const lastReply = (): HTMLElement =>
    within(button()).getByText('Last reply 10 min ago')

  it('hides the time of the last reply below the md breakpoint', () => {
    renderCard()
    expect(valueOf(lastReply(), 'display', { screen: PHONE })).toBe('none')
  })

  it('still shows the time of the last reply from 769 px up', () => {
    renderCard()
    expect(valueOf(lastReply(), 'display', { screen: DESKTOP })).not.toBe(
      'none'
    )
    expect(
      valueOf(lastReply(), 'display', {
        screen: { width: 769, pointer: 'fine' }
      })
    ).not.toBe('none')
  })

  // Need (Clément, 2026-12-14, screenshot): in a narrow conversation column
  // (370 px, a side pane of a wide window) the button wrapped on up to four
  // lines: « Last reply » follows the width of the column, not the window's.
  it('hides the time of the last reply in a column of 560 px or less, in a wide window', () => {
    renderCard()
    const wide = { width: 1280, pointer: 'fine' } as const
    expect(
      valueOf(lastReply(), 'display', { screen: { ...wide, column: 370 } })
    ).toBe('none')
    expect(
      valueOf(lastReply(), 'display', { screen: { ...wide, column: 560 } })
    ).toBe('none')
  })

  it('shows the time of the last reply in a column wider than 560 px', () => {
    renderCard()
    expect(
      valueOf(lastReply(), 'display', {
        screen: { width: 1280, pointer: 'fine', column: 561 }
      })
    ).not.toBe('none')
  })

  // Need (Clément, 2026-12-14, real Chrome): in a column of 560 px or less the
  // words « View thread › » made the button grow and wrap on hover: they stay
  // hidden, on hover and on keyboard focus; a wider column still shows them.
  describe('« View thread › » in a narrow column', () => {
    const viewWords = (): HTMLElement => screen.getByTestId('thread-view')
    const at = (column: number) =>
      ({ width: 1280, pointer: 'fine', column }) as const
    // `valueOf` takes the last rule of the sheet, and the words' own
    // `display: none` comes after the rules of the button: only the rules
    // that reveal the words on a state (hover, focus) are read here.
    const revealed = (column: number, state: string | null): string | null =>
      rulesFor(viewWords(), { screen: at(column), state })
        .filter(rule => rule.selectorText.includes('[data-thread-view]'))
        .map(rule => declared(rule, 'display'))
        .at(-1) ?? null
    // MUI marks the button this way when the keyboard focuses it
    const focusByKeyboard = (): void => {
      button().classList.add('Mui-focusVisible')
    }

    it('stays hidden on hover in a column of 560 px or less', () => {
      renderCard()
      for (const column of [320, 370, 560])
        expect(revealed(column, ':hover')).toBe('none')
    })

    it('stays hidden on keyboard focus in a column of 560 px or less', () => {
      renderCard()
      focusByKeyboard()
      for (const column of [320, 370, 560])
        expect(revealed(column, null)).toBe('none')
    })

    it('still shows on hover in a wider column', () => {
      renderCard()
      expect(revealed(561, ':hover')).not.toBe('none')
    })

    it('still shows on keyboard focus in a wider column', () => {
      renderCard()
      focusByKeyboard()
      expect(revealed(561, null)).not.toBe('none')
    })
  })

  it('never wraps the count', () => {
    renderCard({ countLabel: '1 comment' })
    expect(getComputedStyle(screen.getByText('1 comment')).whiteSpace).toBe(
      'nowrap'
    )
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
