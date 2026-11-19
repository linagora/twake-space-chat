/** @jest-environment jsdom */
// Emil skills audit (break-ui, report E #4, #5), asked by Clément,
// 2026-11-09: user text in Arabic or Hebrew reads in its own order, the
// `!`, `?` and numbers at its end on the right side (D632).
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

// Clément, 2026-11-19: a forwarded message read as written by the forwarder.
// It says « Forwarded message », with a small icon, at the top of its bubble.
describe('MessageBubble, a forwarded message', () => {
  it.each([
    ['of someone else', false],
    ['of the user', true]
  ])('a forwarded message %s says so in its bubble', (_whose, isOwn) => {
    renderBubble({ isOwn, forwardedLabel: 'Forwarded message' })

    expect(screen.getByText('Forwarded message')).toBeTruthy()
    expect(screen.getByTestId('message-forwarded-mark').textContent).toBe(
      'Forwarded message'
    )
  })

  it('the mark comes before the words of the message', () => {
    renderBubble({ content: 'the news', forwardedLabel: 'Forwarded message' })

    const mark = screen.getByTestId('message-forwarded-mark')
    expect(
      mark.compareDocumentPosition(screen.getByText('the news')) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it('its icon is decoration: a screen reader hears the words alone', () => {
    renderBubble({ forwardedLabel: 'Forwarded message' })

    const icon = screen
      .getByTestId('message-forwarded-mark')
      .querySelector('svg')
    expect(icon).not.toBe(null)
    expect(icon?.closest('[aria-hidden="true"]')).not.toBe(null)
  })

  it.each([
    ['without a label', {}],
    ['with a null label', { forwardedLabel: null }]
  ])('a message somebody wrote, %s, has no mark', (_case, props) => {
    renderBubble(props)

    expect(screen.queryByTestId('message-forwarded-mark')).toBe(null)
  })
})
