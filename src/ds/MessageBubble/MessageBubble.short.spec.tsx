/** @jest-environment jsdom */
// The quote of a reply has no variant of its own on a short screen (Clément,
// 2026-12-02): the line of every screen, « ↩ {author} {text} ». Guard: a short
// and a normal screen show the same quote, comfortable or compact.
import { screen } from '@testing-library/react'

import { DensityProvider } from '@/ds/Density/Density'
import { renderWithTheme } from '@/test/renderWithTheme'
import { ARROW, ghostOf, hiddenWords, shownWords } from '@/test/replyQuote'
import { stubScreen } from '@/test/shortScreen'

import { MessageBubble } from './MessageBubble'

function seen(isShort: boolean, isCompact: boolean): [string, string, string] {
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
          text: 'Who brings the cake?',
          lead: 'Reply to ',
          onClick: jest.fn()
        }}
      />
    </DensityProvider>
  )
  const quote = screen.getByTestId('message-quote')
  return [
    shownWords(quote),
    hiddenWords(quote),
    getComputedStyle(ghostOf(quote)).fontSize
  ]
}

describe.each([
  ['comfortable', false],
  ['compact', true]
])('the quote of a reply, %s', (_, isCompact) => {
  it('is the same on a short screen and on a normal one', () => {
    const normal = seen(false, isCompact)
    document.body.replaceChildren()
    const short = seen(true, isCompact)

    expect(normal[0]).toBe(`${ARROW} Bob Who brings the cake?`)
    expect(normal[1]).toBe('Reply to Bob')
    expect(short).toEqual(normal)
  })
})
