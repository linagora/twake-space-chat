/** @jest-environment jsdom */
// « All on the left » (Clément, 2026-12-08): the read tick of an own message
// and the seen avatars stand on ONE line, UNDER the message, aligned left.
// Not in the header after the time, not after the text. The bubble layout is
// unchanged: the tick stays in the time row of the bubble.
//
// jsdom lays nothing out: the spec reads the DOM (order, containment) and the
// alignment rules of the page.
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { MessageBubble, type MessageBubbleProps } from './MessageBubble'

const render = (props: Partial<MessageBubbleProps> = {}): void => {
  renderWithTheme(
    <MessageBubble
      isOwn
      isAllLeft
      author="Alice Martin"
      content="hello flat"
      time="10:31"
      isFirstOfGroup
      isLastOfGroup
      status={<span data-testid="tick">✓✓</span>}
      {...props}
    />
  )
}

const footer = <span data-testid="seen-by">avatars</span>
const tick = (): HTMLElement => screen.getByTestId('tick')
const text = (): HTMLElement => screen.getByText('hello flat')

/** Nearest ancestor of the tick that also holds `other`. */
const sharedRow = (other: HTMLElement): HTMLElement => {
  for (let n = tick().parentElement; n; n = n.parentElement) {
    if (n.contains(other)) return n
  }
  throw new Error('the tick and the avatars share no ancestor')
}
/** The line under the message: after the text, never holding it. */
const expectUnderMessage = (line: HTMLElement): void => {
  expect(line.contains(text())).toBe(false)
  expect(
    text().compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy()
}
/** Left aligned: neither the line nor what it holds is pushed to the end. */
const expectLeft = (line: HTMLElement, inner: HTMLElement[]): void => {
  expect(['flex-end', 'end', 'right']).not.toContain(
    getComputedStyle(line).justifyContent
  )
  for (const start of inner) {
    for (let n: HTMLElement | null = start; n; n = n.parentElement) {
      expect(['flex-end', 'end', 'right']).not.toContain(
        getComputedStyle(n).alignSelf
      )
      if (n === line) break
    }
  }
}

describe('MessageBubble, all on the left: tick and seen avatars on one line', () => {
  it('first of a group: the tick leaves the header and shares a left line under the message with the avatars', () => {
    render({ footer })
    expect(screen.getByTestId('message-header').contains(tick())).toBe(false)
    const line = sharedRow(screen.getByTestId('seen-by'))
    expectUnderMessage(line)
    expectLeft(line, [tick(), screen.getByTestId('seen-by')])
  })

  it('a following message: the tick is not next to the text but on the line under it with the avatars', () => {
    render({ isFirstOfGroup: false, footer })
    const line = sharedRow(screen.getByTestId('seen-by'))
    expectUnderMessage(line)
    expect(text().parentElement?.contains(tick())).toBe(false)
    expectLeft(line, [tick(), screen.getByTestId('seen-by')])
  })

  it('with no avatars the tick is still alone on its line under the message', () => {
    render()
    expect(screen.getByTestId('message-header').contains(tick())).toBe(false)
    const line = tick().parentElement
    if (!line) throw new Error('no line')
    expectUnderMessage(line)
    expect(text().parentElement?.contains(tick())).toBe(false)
    expectLeft(line, [tick()])
  })

  it('a following message with no avatars: the tick is alone under the text, not beside it', () => {
    render({ isFirstOfGroup: false })
    expect(text().parentElement?.contains(tick())).toBe(false)
    const line = tick().parentElement
    if (!line) throw new Error('no line')
    expectUnderMessage(line)
  })

  it('short screen: the seen slot shares the left line with the tick', () => {
    render({ seen: footer })
    const line = sharedRow(screen.getByTestId('seen-by'))
    expectUnderMessage(line)
    expectLeft(line, [tick(), screen.getByTestId('seen-by')])
  })

  it('the bubble layout is unchanged: the tick stays in the time row of the bubble', () => {
    render({ isAllLeft: false, footer })
    const time = screen.getByText('10:31')
    expect(time.parentElement?.contains(tick())).toBe(true)
  })
})
