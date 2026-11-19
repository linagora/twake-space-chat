/** @jest-environment jsdom */
// Emil skills audit (break-ui, report E #4, #5), asked by Clément,
// 2026-11-09: user text in Arabic or Hebrew reads in its own order, the
// `!`, `?` and numbers at its end on the right side (D632).
import { screen, within } from '@testing-library/react'

import { isolatesText } from '@/test/isolatesText'
import { renderWithTheme } from '@/test/renderWithTheme'

import { MessageBubble, type MessageBubbleProps } from './MessageBubble'

const ARABIC = 'مرحبا بالجميع! الاجتماع في 10:30'
const HEBREW_NAME = 'שלום כהן'

const renderBubble = (props: Partial<MessageBubbleProps> = {}): void => {
  renderWithTheme(
    <MessageBubble
      isOwn={false}
      author="Alice"
      content="hello"
      time="10:31"
      isFirstOfGroup
      {...props}
    />
  )
}

describe('MessageBubble, text written right to left', () => {
  it('a message in Arabic takes its direction from its words', () => {
    renderBubble({ content: ARABIC })

    expect(screen.getByText(ARABIC)).toBeTruthy()
    expect(isolatesText(ARABIC)).toBe(true)
  })

  it('an author named in Hebrew keeps their name in its order', () => {
    renderBubble({ author: HEBREW_NAME })

    expect(screen.getByText(HEBREW_NAME)).toBeTruthy()
    expect(isolatesText(HEBREW_NAME)).toBe(true)
  })

  it('a quoted message in Arabic keeps its author and its words in their order', () => {
    renderBubble({ quote: { author: HEBREW_NAME, text: ARABIC } })

    expect(screen.getByTestId('message-quote').textContent).toContain(ARABIC)
    expect(isolatesText(HEBREW_NAME, screen.getByTestId('message-quote'))).toBe(
      true
    )
    expect(isolatesText(ARABIC, screen.getByTestId('message-quote'))).toBe(true)
  })

  it('a message in English is left as it is: nothing turns it around', () => {
    renderBubble({ content: 'Meeting at 10:30!' })

    // dir="auto" reads English left to right: the same box serves both
    expect(screen.getByText('Meeting at 10:30!')).toBeTruthy()
    expect(screen.getByText('Meeting at 10:30!').closest('[dir="rtl"]')).toBe(
      null
    )
  })
})

// The reactions are a pill over the foot of the bubble, 12 px up over it
// (D738): a bubble with reactions keeps 12 px more at its foot, so that the
// pill covers neither the time nor the read ticks.
describe('MessageBubble, room for the reactions at its foot', () => {
  /** A length of the theme in px, the spacing unit being 8 px. */
  const px = (length: string): number =>
    length
      .replace(/var\(--twake-spacing\)/g, '8px')
      .replace(/calc|[()]/g, '')
      .split('+')
      .reduce(
        (sum, term) =>
          sum +
          term.split('*').reduce((product, factor) => {
            const value = /^\s*(\d*\.?\d+)(px)?\s*$/.exec(factor)?.[1]
            if (value === undefined)
              throw new Error(`Length not understood: « ${length} »`)
            return product * Number(value)
          }, 1),
        0
      )

  const padding = (
    props: Partial<MessageBubbleProps>
  ): { top: number; bottom: number } => {
    const { container, unmount } = renderWithTheme(
      <MessageBubble
        isOwn={false}
        author="Alice"
        content="hello"
        time="10:31"
        isFirstOfGroup
        {...props}
      />
    )
    const style = getComputedStyle(
      within(container).getByTestId('message-bubble')
    )
    const box = { top: px(style.paddingTop), bottom: px(style.paddingBottom) }
    unmount()
    return box
  }

  const pill = <div data-testid="reactions">💜</div>

  it.each([
    ['comfortable', false],
    ['compact', true]
  ])(
    'a %s bubble with reactions keeps 12 px more at its foot',
    (_layout, isDense) => {
      const bare = padding({ isDense })
      const reacted = padding({ isDense, reactions: pill })
      expect(reacted.bottom - bare.bottom).toBe(12)
      expect(reacted.top).toBe(bare.top)
    }
  )

  it('an own bubble with reactions keeps 12 px more at its foot too', () => {
    const bare = padding({ isOwn: true })
    const reacted = padding({ isOwn: true, reactions: pill })
    expect(reacted.bottom - bare.bottom).toBe(12)
  })

  it('a bubble without reactions keeps the same margin above and under its text', () => {
    const bare = padding({})
    expect(bare.bottom).toBe(bare.top)
    expect(bare.bottom).toBe(8)
  })
})
