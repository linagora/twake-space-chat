/** @jest-environment jsdom */
// In a flat row (« All on the left », Clément, 2026-12-04) the message answered
// is one plain line above the text, at its left edge: the arrow, the quoted
// author in bold, the quoted text cut by an ellipsis, as wide as the row. No
// pill: no background, no outline, no rounded box, no padding that shifts it.
// With bubbles the ghost pill stays (MessageBubble.reply.spec.tsx).
// 2026-12-07 (accepted design UG1C3sNohy7E9KMyKpDzsh): in a flat row the arrow
// gives way to the small avatar of the quoted author and the line stands above
// the header (MessageBubble.flatQuoteAbove.spec.tsx).
import { fireEvent, screen, within } from '@testing-library/react'

import { reachesWith, styleRules } from '@/test/cssRules'
import { renderWithTheme } from '@/test/renderWithTheme'
import { hiddenWords, nameOf, shownWords, styleUp } from '@/test/replyQuote'

import { MessageBubble, type MessageBubbleProps } from './MessageBubble'

const QUOTED = 'Who brings the cake?'

const render = (props: Partial<MessageBubbleProps> = {}): void => {
  renderWithTheme(
    <MessageBubble
      isOwn={false}
      isAllLeft
      author="Alice Martin"
      content="Count me in"
      time="10:31"
      isFirstOfGroup
      isLastOfGroup
      quote={{ author: 'Bob', text: QUOTED }}
      {...props}
    />
  )
}

const quote = (): HTMLElement => screen.getByTestId('message-quote')
/** The quote and every box in it. */
const boxes = (): Element[] => [quote(), ...quote().querySelectorAll('*')]
/** The caption for screen readers: clipped to 1 px, with a -1 px margin. */
const isCaption = (box: Element): boolean =>
  getComputedStyle(box).width === '1px'
/** The left and right values of a `padding` shorthand (jsdom keeps it whole). */
const horizontalPadding = (shorthand: string): string[] => {
  const parts = shorthand.match(/(?:[^\s(]|\([^)]*\))+/g) ?? []
  const [top = '0', right = top, bottom = top, left = right] = parts
  void top
  void bottom
  return [left, right]
}
const NONE = ['', 'none', '0px', '0']
const CLEAR = ['', 'transparent', 'rgba(0, 0, 0, 0)']

describe('the reply quote of a flat row (All on the left)', () => {
  it('is one line: the quoted author, then the quoted text, with no arrow', () => {
    render()
    expect(shownWords(quote())).toBe(`Bob ${QUOTED}`)
  })

  it('shows the quoted author in bold', () => {
    render()
    expect(
      Number(styleUp(nameOf(quote(), 'Bob'), quote(), 'font-weight'))
    ).toBeGreaterThanOrEqual(600)
  })

  it('stands above the text, in the same column', () => {
    render()
    const text = screen.getByText('Count me in')
    expect(
      quote().compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING
    ).not.toBe(0)
    expect(
      screen.queryByTestId('message-bubble')?.contains(quote()) ?? false
    ).toBe(false)
  })

  it('is no pill: no background, no outline, no border, no rounded box', () => {
    render()
    for (const box of boxes()) {
      const style = getComputedStyle(box)
      expect(CLEAR).toContain(style.backgroundColor)
      expect(
        style.backgroundImage === '' || style.backgroundImage === 'none'
      ).toBe(true)
      expect(['', 'none']).toContain(style.outlineStyle)
      expect(NONE).toContain(style.outlineWidth)
      expect(NONE).toContain(style.borderTopWidth)
      expect(NONE).toContain(style.borderLeftWidth)
      expect(NONE).toContain(style.borderRadius)
    }
  })

  it('has no horizontal padding that would shift it from the left edge of the text', () => {
    render()
    for (const box of boxes().filter(b => !isCaption(b))) {
      const style = getComputedStyle(box)
      expect(
        horizontalPadding(style.padding).every(v => NONE.includes(v))
      ).toBe(true)
      for (const side of [
        'paddingLeft',
        'paddingRight',
        'paddingInlineStart',
        'paddingInlineEnd',
        'marginLeft',
        'marginInlineStart'
      ] as const)
        expect(NONE).toContain(style[side])
    }
  })

  it('may run as wide as the row: no cap of 460 px', () => {
    render({ quote: { author: 'Bob', text: 'a long quoted text '.repeat(30) } })
    for (const box of boxes())
      expect(getComputedStyle(box).maxWidth).not.toMatch(/460px/)
  })

  it('cuts the quoted text on one line with an ellipsis', () => {
    render({ quote: { author: 'Bob', text: 'a long quoted text '.repeat(30) } })
    const text = within(quote()).getByText(/a long quoted text/)
    const style = getComputedStyle(text)
    expect(style.whiteSpace).toBe('nowrap')
    expect(style.overflow).toBe('hidden')
    expect(style.textOverflow).toBe('ellipsis')
  })

  it('says « Reply to {name} » to screen readers alone', () => {
    render({
      quote: { author: 'Bob', text: QUOTED, lead: 'Reply to ', trail: ':' }
    })
    expect(hiddenWords(quote())).toBe('Reply to Bob :')
    expect(shownWords(quote())).toBe(`Bob ${QUOTED}`)
  })

  it('shows no bold name for an empty author, the text only', () => {
    render({ quote: { author: '', text: QUOTED } })
    expect(shownWords(quote())).toBe(QUOTED)
  })

  describe('with an action', () => {
    it('is a button that goes to the message answered', () => {
      const onClick = jest.fn()
      render({ quote: { author: 'Bob', text: QUOTED, onClick } })
      const button = screen.getByRole('button', { name: /Bob/ })
      expect(quote().contains(button) || quote() === button).toBe(true)
      fireEvent.click(button)
      expect(onClick).toHaveBeenCalledTimes(1)
    })

    it('shows a focus ring on the keyboard focus', () => {
      render({ quote: { author: 'Bob', text: QUOTED, onClick: jest.fn() } })
      const ring = styleRules().filter(
        rule =>
          rule.cssText.includes('outline') &&
          boxes().some(box => reachesWith(rule, /\.Mui-focusVisible/, box))
      )
      expect(ring.length).toBeGreaterThan(0)
    })
  })

  it('is no button without an action', () => {
    render()
    expect(screen.queryByRole('button', { name: /Bob/ })).toBeNull()
  })

  it('leaves the ghost pill with bubbles', () => {
    render({ isAllLeft: false })
    const pill = boxes().find(
      box => getComputedStyle(box).borderRadius === '16px'
    )
    expect(pill).toBeTruthy()
    if (pill)
      expect(CLEAR).not.toContain(getComputedStyle(pill).backgroundColor)
  })
})

describe('the reply quote of a flat row: one line of at most 600 px', () => {
  const LONG = 'a long quoted text\nover two lines '.repeat(30)

  it('is capped at 600 px, and shrinks when the column is narrower', () => {
    render({ quote: { author: 'Bob', text: LONG } })
    const capped = [quote(), quote().parentElement].find(
      node => node && getComputedStyle(node).maxWidth === '600px'
    )
    expect(capped).toBeTruthy()
    if (capped) expect(getComputedStyle(capped).minWidth).toMatch(/^(0|0px)$/)
  })

  it('stays on one line: no wrap, an ellipsis, the newlines of the text collapsed', () => {
    render({ quote: { author: 'Bob', text: LONG } })
    const text = within(quote()).getByText(/a long quoted text/)
    const style = getComputedStyle(text)
    expect(style.whiteSpace).toBe('nowrap')
    expect(style.overflow).toBe('hidden')
    expect(style.textOverflow).toBe('ellipsis')
    expect(style.display).not.toBe('inline')
    // The line is as high as one line, not as the text
    expect(getComputedStyle(quote()).height).toBe('24px')
  })

  it('is cut by its width, not by a count of characters: the whole text is in the page', () => {
    render({ quote: { author: 'Bob', text: LONG } })
    expect(within(quote()).getByText(/a long quoted text/).textContent).toBe(
      LONG
    )
  })
})
