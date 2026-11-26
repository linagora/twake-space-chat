/** @jest-environment jsdom */
// Clément, 2026-11-26: what marks a message (« Original » of a translated
// one) sits in the row of the time, just before the time, never in a row of
// its own under the text; in a bubble with an attachment too.
import { screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { MessageBubble, type MessageBubbleProps } from './MessageBubble'

const mark = (): ReactElement => <button type="button">Original</button>

const renderBubble = (props: Partial<MessageBubbleProps> = {}): void => {
  renderWithTheme(
    <MessageBubble
      isOwn={false}
      author="Alice"
      content="Hello everyone"
      time="10:31"
      isFirstOfGroup
      beforeTime={mark()}
      {...props}
    />
  )
}

/** The time as written: its text, not the box that holds its row. */
const timeText = (): Text => {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode())
    if (node.textContent === '10:31') return node as Text
  throw new Error('no time')
}

const comesBefore = (first: Node, second: Node): boolean =>
  Boolean(
    first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING
  )

/** The closest box that holds both. */
const commonBox = (a: Element, b: Node): HTMLElement => {
  let box: HTMLElement | null = a.parentElement
  while (box && !box.contains(b)) box = box.parentElement
  if (!box) throw new Error('no common box')
  return box
}

/** Laid out side by side: the closest box of both is a row. */
const sharesALine = (a: Element, b: Node): boolean => {
  const style = getComputedStyle(commonBox(a, b))
  return (
    style.display.includes('flex') && !style.flexDirection.startsWith('column')
  )
}

const theMark = (): HTMLElement =>
  screen.getByRole('button', { name: 'Original' })

describe('MessageBubble, a mark before the time', () => {
  it('draws it on the line of the time, before the time, under the text', () => {
    renderBubble()
    const text = screen.getByText('Hello everyone')

    expect(comesBefore(text, theMark())).toBe(true)
    expect(comesBefore(theMark(), timeText())).toBe(true)
    expect(sharesALine(theMark(), timeText())).toBe(true)
    // Not beside the text: on the line under it
    expect(sharesALine(theMark(), text)).toBe(false)
  })

  it('draws it before the time of a bubble with an attachment too', () => {
    renderBubble({ children: <img alt="A picture" src="about:blank" /> })
    const picture = screen.getByRole('img', { name: 'A picture' })

    expect(comesBefore(picture, theMark())).toBe(true)
    expect(comesBefore(theMark(), timeText())).toBe(true)
    expect(sharesALine(theMark(), timeText())).toBe(true)
  })

  it('keeps it with the time, after the reactions of that row', () => {
    renderBubble({ reactions: <span>👍 2</span> })
    const reactions = screen.getByText('👍 2')

    expect(comesBefore(reactions, theMark())).toBe(true)
    expect(comesBefore(theMark(), timeText())).toBe(true)
    expect(sharesALine(theMark(), timeText())).toBe(true)
  })

  it('shares the line with the pin and « edited »', () => {
    renderBubble({
      editedLabel: 'edited',
      isPinned: true,
      pinnedLabel: 'Pinned'
    })

    expect(sharesALine(theMark(), screen.getByText('edited'))).toBe(true)
    expect(
      sharesALine(theMark(), screen.getByRole('img', { name: 'Pinned' }))
    ).toBe(true)
    expect(comesBefore(theMark(), timeText())).toBe(true)
  })

  it('draws the mark once', () => {
    renderBubble({ children: <img alt="A picture" src="about:blank" /> })

    expect(screen.getAllByRole('button', { name: 'Original' })).toHaveLength(1)
  })
})
