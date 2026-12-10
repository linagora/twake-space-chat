/** @jest-environment jsdom */
// « All on the left » (Clément, 2026-12-10): the read tick of an own message
// stands at the END of the text line, right after the text (like the marks),
// wrapping under it only when the line is full. The seen avatars and the
// footer stay on the line under the message. The tick is never in the header.
// Reason: ticks only show in the « Ticks only » style, where no avatars show,
// so the tick no longer shares the line of the avatars (reverses PR #1613,
// 2026-12-08). The bubble layout is unchanged: the tick stays in the time row.
//
// jsdom lays nothing out: the spec reads the DOM (order, containment) and the
// flex rules of the page.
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

const follows = (a: HTMLElement, b: HTMLElement): boolean =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

/** Nearest ancestor of the tick that also holds `other`. */
const sharedRow = (other: HTMLElement): HTMLElement => {
  for (let n = tick().parentElement; n; n = n.parentElement) {
    if (n.contains(other)) return n
  }
  throw new Error('the tick and the other element share no ancestor')
}

/** The tick stands after the text, in one flex row that holds nothing else of the message. */
const expectTickAfterText = (): void => {
  const row = sharedRow(text())
  expect(follows(text(), tick())).toBe(true)
  const style = getComputedStyle(row)
  expect(style.display).toBe('flex')
  expect(style.flexDirection).not.toBe('column')
  expect(screen.queryByTestId('message-header')?.contains(tick())).not.toBe(
    true
  )
  expect(row.contains(screen.queryByTestId('message-header'))).toBe(false)
  expect(row.contains(screen.queryByTestId('seen-by'))).toBe(false)
}

/** The avatars stand on a line after the text, which does not hold the tick. */
const expectAvatarsUnderText = (): void => {
  const avatars = screen.getByTestId('seen-by')
  const line = avatars.parentElement?.closest('div')
  if (!line) throw new Error('no avatars line')
  expect(follows(text(), avatars)).toBe(true)
  expect(line.contains(text())).toBe(false)
  expect(line.contains(tick())).toBe(false)
  expect(['flex-end', 'end', 'right']).not.toContain(
    getComputedStyle(line).justifyContent
  )
}

describe('MessageBubble, all on the left: the tick ends the text line', () => {
  it('first of a group: the tick follows the text, and is not in the header', () => {
    render()
    expectTickAfterText()
    expect(screen.getByTestId('message-header').contains(tick())).toBe(false)
  })

  it('a following message: the tick follows the text on its line', () => {
    render({ isFirstOfGroup: false })
    expectTickAfterText()
  })

  it('first of a group with seen avatars: the tick stays after the text, the avatars are on a line after it', () => {
    render({ footer })
    expectTickAfterText()
    expectAvatarsUnderText()
  })

  it('a following message with avatars: same, the avatars have a line of their own', () => {
    render({ isFirstOfGroup: false, footer })
    expectTickAfterText()
    expectAvatarsUnderText()
  })

  it('short screen: the seen slot is on a line after the text, without the tick', () => {
    render({ seen: footer })
    expectTickAfterText()
    expectAvatarsUnderText()
  })

  it('with a mark (edited): the tick comes after the text and the mark', () => {
    render({ isFirstOfGroup: false, editedLabel: 'edited' })
    expectTickAfterText()
    expect(follows(screen.getByText('edited'), tick())).toBe(true)
    expect(sharedRow(screen.getByText('edited'))).toBe(sharedRow(text()))
  })

  it('an attachment without text: the tick comes after the attachment, outside the header', () => {
    render({ content: '', children: <div data-testid="attachment">file</div> })
    const attachment = screen.getByTestId('attachment')
    expect(follows(attachment, tick())).toBe(true)
    expect(attachment.contains(tick())).toBe(false)
    expect(screen.getByTestId('message-header').contains(tick())).toBe(false)
    expect(follows(tick(), screen.getByTestId('message-header'))).toBe(false)
  })

  it('the bubble layout is unchanged: the tick stays in the time row of the bubble', () => {
    render({ isAllLeft: false, footer })
    const time = screen.getByText('10:31')
    expect(time.parentElement?.contains(tick())).toBe(true)
  })
})
