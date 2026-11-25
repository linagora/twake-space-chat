/** @jest-environment jsdom */
// Need (Clément, 2026-11-25, Figma « voici le design exact »): the thread of
// a root message is one row at the very bottom of its bubble, under a line:
// the avatars of the people who replied (3 at most, most recent first), the
// thread icon and « N comments ». The last reply (author: text · age) is no
// longer shown. Unread stays said and drawn, resolved stays, and the whole
// row is one button that opens the thread.
// The card of a thread is hovered tens of times a day in the timeline: its
// colour changes quickly, on a curve of the app, not on the 300 ms ease-in-out
// of MUI (Emil skills audit, D633).
import { fireEvent, screen, within } from '@testing-library/react'
import { type ReactNode } from 'react'

import { transitionsOf } from '@/test/motion'
import { renderWithTheme } from '@/test/renderWithTheme'

import { EASE_OUT } from '../motion'
import { ThreadCard, type ThreadCardProps } from './ThreadCard'

const avatarsOf = (names: readonly string[]): ReactNode[] =>
  names.map(name => <span key={name}>{name}</span>)

function renderCard(props: Partial<ThreadCardProps> = {}): jest.Mock {
  const onClick = jest.fn()
  renderWithTheme(
    <ThreadCard
      countLabel="3 comments"
      avatars={avatarsOf(['Ana', 'Ben'])}
      isUnread={false}
      onClick={onClick}
      {...props}
    />
  )
  return onClick
}

const row = (): HTMLElement =>
  screen.getByRole('button', { name: /3 comments/ })

describe('ThreadCard, the row of a thread under its root message', () => {
  it('is one button named by its count of comments', () => {
    renderCard()

    // Read: the name is the count alone, the avatars are decoration
    expect(screen.getByRole('button', { name: '3 comments' })).toBeTruthy()
    expect(screen.getAllByRole('button')).toHaveLength(1)
  })

  it('shows « N comments », with no arrow after it', () => {
    renderCard()

    expect(within(row()).getByText('3 comments')).toBeTruthy()
    expect(row().textContent).not.toContain('›')
  })

  // Its size, 13 px scaled with the settings (D261): src/app/textScaleThreadCard.spec.tsx
  it('writes the count in medium weight', () => {
    renderCard()

    const count = within(row()).getByText('3 comments')
    expect(getComputedStyle(count).fontWeight).toBe('500')
  })

  it('shows the avatars of the people who replied, in the order given', () => {
    renderCard({ avatars: avatarsOf(['Ana', 'Ben']) })

    const ana = within(row()).getByText('Ana')
    const ben = within(row()).getByText('Ben')
    expect(
      ana.compareDocumentPosition(ben) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(within(row()).getAllByTestId('thread-replier')).toHaveLength(2)
  })

  it('shows three avatars at most, the first three given', () => {
    renderCard({ avatars: avatarsOf(['Ana', 'Ben', 'Cid', 'Dan', 'Eve']) })

    expect(within(row()).getByText('Ana')).toBeTruthy()
    expect(within(row()).getByText('Ben')).toBeTruthy()
    expect(within(row()).getByText('Cid')).toBeTruthy()
    expect(within(row()).queryByText('Dan')).toBeNull()
    expect(within(row()).queryByText('Eve')).toBeNull()
    expect(within(row()).getAllByTestId('thread-replier')).toHaveLength(3)
  })

  it('shows the one avatar when a single person replied', () => {
    renderCard({ avatars: avatarsOf(['Ana']) })

    expect(within(row()).getByText('Ana')).toBeTruthy()
    expect(within(row()).getAllByTestId('thread-replier')).toHaveLength(1)
  })

  it('shows the count alone when nobody who replied is known', () => {
    renderCard({ avatars: [] })

    expect(within(row()).getByText('3 comments')).toBeTruthy()
    expect(within(row()).queryAllByTestId('thread-replier')).toHaveLength(0)
  })

  it('draws the thread icon between the avatars and the count, as decoration', () => {
    renderCard()

    const icon = within(row()).getByTestId('thread-icon')
    // Not read: the name of the button says it all
    expect(icon.closest('[aria-hidden="true"]')).not.toBeNull()
    const lastAvatar = within(row()).getByText('Ben')
    const count = within(row()).getByText('3 comments')
    expect(
      lastAvatar.compareDocumentPosition(icon) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(
      icon.compareDocumentPosition(count) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })
})

describe('ThreadCard, unread and resolved', () => {
  it('says how many replies are unread, in the name of the button', () => {
    renderCard({ isUnread: true, unreadLabel: '2 unread messages' })

    expect(
      screen.getByRole('button', { name: /3 comments.*2 unread messages/ })
    ).toBeTruthy()
  })

  it('says nothing unread once the thread is read', () => {
    renderCard({ isUnread: false, unreadLabel: '2 unread messages' })

    expect(screen.getByRole('button', { name: '3 comments' })).toBeTruthy()
    expect(screen.queryByText('2 unread messages')).toBeNull()
  })

  it('shows a resolved thread with a named mark', () => {
    renderCard({ resolvedLabel: 'Resolved' })

    expect(within(row()).getByRole('img', { name: 'Resolved' })).toBeTruthy()
  })

  it('shows no resolved mark on a thread still open', () => {
    renderCard()

    expect(within(row()).queryByRole('img', { name: 'Resolved' })).toBeNull()
  })
})

describe('ThreadCard, opened from anywhere on it', () => {
  it.each([['3 comments'], ['Ana']])(
    'opens the thread on a press on « %s »',
    text => {
      const onClick = renderCard()

      fireEvent.click(within(row()).getByText(text))

      expect(onClick).toHaveBeenCalledTimes(1)
    }
  )

  it('is reached with the keyboard, as a native button', () => {
    renderCard()

    // A native button: Tab reaches it, Enter and Space press it
    expect(row().tagName).toBe('BUTTON')
    expect(row().hasAttribute('disabled')).toBe(false)
    row().focus()
    expect(document.activeElement).toBe(row())
  })

  it('changes colour on hover in 200 ms at most, on a curve of the app', () => {
    renderCard()

    const hover = transitionsOf(row()).find(
      ({ property }) => property === 'background-color'
    )
    expect(hover).toBeDefined()
    expect(hover?.ms).toBeLessThanOrEqual(200)
    // A colour eases (CSS `ease`), or follows the curve of the app
    expect(['ease', EASE_OUT]).toContain(hover?.easing)
  })
})
