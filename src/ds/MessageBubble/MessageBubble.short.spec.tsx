/** @jest-environment jsdom */
// Short screen mode, PR 1 (need of 2026-12-02, point 1): the quote of a reply
// has no caption line. The ghost above the bubble holds « ↩ {author} {text} »
// on one line, 14 px; with no author known, « ↩ Reply {text} ». Same click,
// same accessible content. On a normal screen the caption stays (D834).
import { fireEvent, screen, within } from '@testing-library/react'

import { DensityProvider } from '@/ds/Density/Density'
import { renderWithTheme } from '@/test/renderWithTheme'
import { stubScreen } from '@/test/shortScreen'

import { MessageBubble, type MessageBubbleProps } from './MessageBubble'
import { type Quote } from './ReplyQuote'

const QUOTED = 'Who brings the cake?'

function renderReply(
  isShort: boolean,
  isCompact: boolean,
  quote: Partial<Quote> = {},
  props: Partial<MessageBubbleProps> = {}
): void {
  stubScreen(isShort)
  renderWithTheme(
    <DensityProvider compact={isCompact}>
      <MessageBubble
        isOwn={false}
        author="Alice"
        content="Count me in"
        time="10:31"
        isFirstOfGroup
        quote={{
          author: 'Bob',
          text: QUOTED,
          lead: 'Reply to ',
          onClick: jest.fn(),
          ...quote
        }}
        {...props}
      />
    </DensityProvider>
  )
}

const quote = (): HTMLElement => screen.getByTestId('message-quote')

/** A size, a value of `property` set on the element or the closest one above it, up to the quote. */
function declared(element: Element, property: string): string {
  for (
    let node: Element | null = element;
    node && quote().parentElement?.contains(node);
    node = node.parentElement
  ) {
    const value = getComputedStyle(node).getPropertyValue(property)
    if (value) return value
  }
  return ''
}

/** The deepest element of the quote that holds all of `parts`. */
function holding(...parts: string[]): HTMLElement {
  const all = [quote(), ...quote().querySelectorAll<HTMLElement>('*')]
  const holders = all.filter(element =>
    parts.every(part => element.textContent.includes(part))
  )
  const deepest = holders.at(-1)
  if (!deepest) throw new Error('nothing holds the quote')
  return deepest
}

/** What the eye sees of the quote: its text, but for what is clipped for readers. */
function visibleTextOf(root: HTMLElement): string {
  // The arrow is aria-hidden but drawn: only the clip of readers hides
  const hidden = (element: Element): boolean =>
    getComputedStyle(element).width === '1px'
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let text = ''
  for (let node = walker.nextNode(); node; node = walker.nextNode())
    if (node.parentElement && !hidden(node.parentElement))
      text += node.textContent ?? ''
  return text
}

const size = (element: Element): number => {
  const value = declared(element, 'font-size')
  return value.endsWith('rem') ? parseFloat(value) * 16 : parseFloat(value)
}

const DENSITIES = [
  ['comfortable', false],
  ['compact', true]
] as const

describe.each(DENSITIES)('the quote of a reply, %s', (_, isCompact) => {
  it('is one line on a short screen: the author, then the text, in the ghost', () => {
    renderReply(true, isCompact)

    const ghost = holding('Bob', QUOTED)
    expect(visibleTextOf(quote()).trim()).toMatch(
      /^↩︎?\s*Bob\s*Who brings the cake\?$/
    )
    expect(ghost.textContent).toContain('Bob')
    expect(declared(ghost, 'white-space')).toBe('nowrap')
    expect(size(ghost)).toBe(14)
  })

  it('sets the author apart on a short screen: weight 600, the text not', () => {
    renderReply(true, isCompact)

    expect(declared(within(quote()).getByText('Bob'), 'font-weight')).toBe(
      '600'
    )
    expect(declared(holding(QUOTED), 'font-weight')).not.toBe('600')
  })

  it('gives the author of the quote the capital of a name on a short screen, as a bubble does (D209)', () => {
    renderReply(true, isCompact, { author: 'bob' })

    expect(
      within(quote()).getByText('bob').closest('.capitalised-name')
    ).not.toBeNull()
  })

  it('leaves the id of an author as it is on a short screen (D383)', () => {
    renderReply(true, isCompact, { author: '@bob:example.org' })

    const name = within(quote()).getByText('@bob:example.org')
    expect(name.closest('.capitalised-name')).toBeNull()
    expect(declared(name, 'font-weight')).toBe('600')
  })

  it('keeps the caption author as it was on a normal screen (regression guard)', () => {
    renderReply(false, isCompact)

    expect(declared(within(quote()).getByText('Bob'), 'font-weight')).not.toBe(
      '600'
    )
  })

  it('shows no caption line on a short screen: « Reply to » is not drawn', () => {
    renderReply(true, isCompact)

    expect(visibleTextOf(quote())).not.toMatch(/Reply to/)
    // the author is not in a line of its own, above the text
    const lines = Array.from(quote().querySelectorAll<HTMLElement>('*')).filter(
      element =>
        element.textContent.trim() === 'Bob' && element.tagName !== 'BDI'
    )
    expect(lines).toHaveLength(0)
  })

  it('keeps its accessible content: the author and the text, said as a reply', () => {
    renderReply(true, isCompact)

    const button = screen.getByRole('button', { name: /Who brings the cake/ })
    expect(button).toBe(quote())
    expect(button.getAttribute('aria-label') ?? button.textContent).toMatch(
      /reply/i
    )
    expect(
      screen.getByRole('button', {
        name: /Bob.*Who brings the cake|Who brings the cake.*Bob/
      })
    ).toBeTruthy()
  })

  it('goes to the quoted message on a click on the author or on the text, one button for the keyboard', () => {
    const onClick = jest.fn()
    renderReply(true, isCompact, { onClick })

    const button = screen.getByRole('button', { name: /Who brings the cake/ })
    expect(button.tabIndex).toBe(0)
    expect(within(button).queryByRole('button')).toBeNull()
    fireEvent.click(within(button).getByText(QUOTED))
    fireEvent.click(within(button).getByText('Bob'))
    expect(onClick).toHaveBeenCalledTimes(2)
  })

  it('is no button without a click action, as before', () => {
    renderReply(true, isCompact, { onClick: undefined })

    expect(
      screen.queryByRole('button', { name: /Who brings the cake/ })
    ).toBeNull()
    expect(visibleTextOf(quote())).toContain('Bob')
  })

  it('says « Reply » in place of the author when none is known, in the same line', () => {
    renderReply(true, isCompact, { author: '', lead: 'Reply' })

    expect(visibleTextOf(quote()).trim()).toMatch(
      /^↩︎?\s*Reply\s*Who brings the cake\?$/
    )
    expect(declared(holding('Reply', QUOTED), 'white-space')).toBe('nowrap')
  })

  it('stays out of the bubble of the answer, before it, the sender name inside', () => {
    renderReply(true, isCompact)

    const bubble = screen.getByTestId('message-bubble')
    expect(bubble.contains(quote())).toBe(false)
    expect(
      quote().compareDocumentPosition(bubble) & Node.DOCUMENT_POSITION_FOLLOWING
    ).not.toBe(0)
    expect(within(bubble).getByText('Alice')).toBeTruthy()
    expect(bubble.textContent).not.toContain('Bob')
  })

  it('keeps the caption and the ghost of D834 on a normal screen (regression guard)', () => {
    renderReply(false, isCompact)

    expect(visibleTextOf(quote())).toMatch(/Reply to\s*Bob/)
    expect(
      Array.from(quote().children).filter(child => child.tagName === 'DIV')
    ).toHaveLength(2)
    expect(size(holding(QUOTED))).toBe(13)
  })
})
