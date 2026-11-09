/** @jest-environment jsdom */
// Emil skills audit (break-ui, report E #4, #5), asked by Clément,
// 2026-11-09: user text in Arabic or Hebrew reads in its own order, the
// `!`, `?` and numbers at its end on the right side (Dxxx).
import { screen } from '@testing-library/react'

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
