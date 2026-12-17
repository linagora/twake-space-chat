/** @jest-environment jsdom */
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

const statusEl = (): HTMLElement => {
  const el = tick().closest<HTMLElement>('[data-flat-status]')
  if (!el) throw new Error('the tick is not in a [data-flat-status] element')
  return el
}

const textBox = (): HTMLElement => {
  const box = statusEl().parentElement
  if (!box) throw new Error('no text box')
  return box
}

const expectTickAfterText = (): void => {
  const box = textBox()
  expect(box.contains(text())).toBe(true)
  expect(follows(text(), tick())).toBe(true)
  expect(screen.queryByTestId('message-header')?.contains(tick())).not.toBe(
    true
  )
  expect(box.contains(screen.queryByTestId('message-header'))).toBe(false)
  expect(box.contains(screen.queryByTestId('seen-by'))).toBe(false)
}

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
    expect(textBox().contains(screen.getByText('edited'))).toBe(true)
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

describe('MessageBubble, all on the left: the status is pinned at the bottom right of the text', () => {
  it('the text box shrinks to its content, never wider than its column, and positions the status', () => {
    render()
    const style = getComputedStyle(textBox())
    expect(style.position).toBe('relative')
    expect(style.width).toBe('fit-content')
    expect(style.maxWidth).toBe('100%')
  })

  it('the status is taken out of the flow, at the bottom right of the box', () => {
    render()
    const style = getComputedStyle(statusEl())
    expect(style.position).toBe('absolute')
    expect(style.right).toBe('0px')
    expect(style.bottom).toBe('0px')
  })

  it('with a mark (edited): same box, the status stays at its bottom right after the mark', () => {
    render({ isFirstOfGroup: false, editedLabel: 'edited' })
    expect(getComputedStyle(textBox()).width).toBe('fit-content')
    expect(getComputedStyle(statusEl()).position).toBe('absolute')
    expect(follows(screen.getByText('edited'), tick())).toBe(true)
  })

  it('a text with no mark nor status has no pinned box', () => {
    render({ status: undefined })
    expect(document.querySelector('[data-flat-status]')).toBeNull()
    const box = text().parentElement
    if (!box) throw new Error('the text has no parent')
    expect(getComputedStyle(box).position).not.toBe('relative')
  })
})
