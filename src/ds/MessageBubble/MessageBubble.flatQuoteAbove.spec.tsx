/** @jest-environment jsdom */
// Need (Clément, 2026-12-07, accepted design UG1C3sNohy7E9KMyKpDzsh), « All on
// the left » only: the recall line of a reply stands ABOVE the header (name and
// time) of the message, not under it. It shows the small avatar of the quoted
// author, his name and the quoted text on one line; the whole line is one
// control that opens the quoted message, 24 px high at least (WCAG 2.2 target
// size). A decorative connector (aria-hidden, outside the control) joins it to
// the avatar column. Bubbles keep the ghost pill under the header, as today.
//
// Hooks the implementation owes: `Quote.avatar` (a node, drawn in the line by
// the caller, 16 px), `data-testid="reply-connector"` for the connector.
import { fireEvent, screen } from '@testing-library/react'

import { nameOf } from '@/test/replyQuote'
import { renderWithTheme } from '@/test/renderWithTheme'

import { MessageBubble, type MessageBubbleProps } from './MessageBubble'

const QUOTED = 'Who brings the cake?'

const render = (props: Partial<MessageBubbleProps> = {}): jest.Mock => {
  const onClick = jest.fn()
  renderWithTheme(
    <MessageBubble
      isOwn={false}
      isAllLeft
      author="Alice Martin"
      content="Count me in"
      time="10:31"
      isFirstOfGroup
      isLastOfGroup
      quote={{
        author: 'Bob',
        text: QUOTED,
        avatar: <span data-testid="quote-avatar" />,
        onClick
      }}
      {...props}
    />
  )
  return onClick
}

const quote = (): HTMLElement => screen.getByTestId('message-quote')
const header = (): HTMLElement => screen.getByTestId('message-header')
const before = (a: Element, b: Element): boolean =>
  (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
const px = (value: string): number => parseFloat(value) || 0

describe('the reply quote of a flat row, above the header', () => {
  it('stands above the name and the time of the message, not under them', () => {
    render()
    expect(before(quote(), header())).toBe(true)
  })

  it('still stands above the text', () => {
    render()
    expect(before(quote(), screen.getByText('Count me in'))).toBe(true)
  })

  it('shows the avatar of the quoted author in the line, before his name', () => {
    render()
    const avatar = screen.getByTestId('quote-avatar')
    expect(quote().contains(avatar)).toBe(true)
    expect(before(avatar, nameOf(quote(), 'Bob'))).toBe(true)
  })

  it('shows no avatar slot when the quote has none', () => {
    render({ quote: { author: 'Bob', text: QUOTED, onClick: jest.fn() } })
    expect(screen.queryByTestId('quote-avatar')).toBeNull()
  })

  it('is one control that opens the quoted message', () => {
    const onClick = render()
    const buttons = screen.getAllByRole('button', { name: /Bob/ })
    const control = buttons.find(b => b === quote() || quote().contains(b))
    expect(control).toBeTruthy()
    if (control) fireEvent.click(control)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('opens the quoted message on a press on its avatar too', () => {
    const onClick = render()
    fireEvent.click(screen.getByTestId('quote-avatar'))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('is at least 24 px high, the size of a target of WCAG 2.2', () => {
    render()
    const style = getComputedStyle(quote())
    expect(
      Math.max(px(style.minHeight), px(style.height))
    ).toBeGreaterThanOrEqual(24)
  })

  it('draws a connector to the avatar column, hidden from screen readers and outside the control', () => {
    render()
    const connector = screen.getByTestId('reply-connector')
    expect(connector.getAttribute('aria-hidden')).toBe('true')
    expect(quote().contains(connector)).toBe(false)
  })

  it('draws no connector without a quote', () => {
    render({ quote: null })
    expect(screen.queryByTestId('reply-connector')).toBeNull()
  })

  it('keeps the words for screen readers as today', () => {
    render({
      quote: {
        author: 'Bob',
        text: QUOTED,
        lead: 'Reply to ',
        trail: ':',
        onClick: jest.fn()
      }
    })
    expect(screen.getByRole('button', { name: /Reply to Bob/ })).toBeTruthy()
  })

  it('stands above a message that has no header, in the group after the first', () => {
    render({ isFirstOfGroup: false })
    expect(screen.queryByTestId('message-header')).toBeNull()
    expect(before(quote(), screen.getByText('Count me in'))).toBe(true)
  })
})

describe('the reply quote with bubbles', () => {
  it('stays under the header, as before, with no connector', () => {
    render({ isAllLeft: false })
    expect(screen.queryByTestId('reply-connector')).toBeNull()
    expect(quote()).toBeTruthy()
    expect(screen.queryByTestId('message-header')).toBeNull()
  })

  it('keeps its arrow and the ghost pill', () => {
    render({ isAllLeft: false })
    expect(quote().textContent).toContain('↩')
    const pill = [quote(), ...quote().querySelectorAll('*')].find(
      box => getComputedStyle(box).borderRadius === '16px'
    )
    expect(pill).toBeTruthy()
  })
})
