/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { isolatesText } from '@/test/isolatesText'
import { renderWithTheme } from '@/test/renderWithTheme'

import { PinnedCard } from './PinnedCard'

const labels = {
  readAll: 'Read all',
  showLess: 'Show less',
  open: 'Go to message',
  unpin: 'Unpin'
}

function draw(author: string, body: string): void {
  renderWithTheme(
    <PinnedCard
      avatar={null}
      author={author}
      sentAt="Nov 12, 9:00 AM"
      position={1}
      labels={labels}
      onOpen={() => undefined}
    >
      {body}
    </PinnedCard>
  )
}

// D632: what a user wrote sits in a box of its own that takes its direction
// from its content, and a name with no break never overflows its card.
describe('PinnedCard, user text', () => {
  const ARABIC = 'مرحبا بالجميع، الاجتماع عند الظهر'
  const UNBREAKABLE = 'Benachrichtigungseinstellungen'.repeat(4)

  it('reads the author in Arabic from right to left', () => {
    draw(ARABIC, 'Hello')

    expect(isolatesText(ARABIC)).toBe(true)
  })

  it('reads the pinned message in Arabic from right to left', () => {
    draw('Alice', ARABIC)

    expect(isolatesText(ARABIC)).toBe(true)
  })

  it('breaks an author with no break rather than overflow the card', () => {
    draw(UNBREAKABLE, 'Hello')

    const style = getComputedStyle(screen.getByText(UNBREAKABLE))
    expect(['anywhere', 'break-word']).toContain(style.overflowWrap)
  })

  it('breaks an unfolded body with no break rather than overflow the card', () => {
    // jsdom has no layout: a body that reports one more line than it shows
    // is cut, so that « Read all » is offered
    const scroll = jest
      .spyOn(HTMLElement.prototype, 'scrollHeight', 'get')
      .mockReturnValue(200)
    draw('Alice', UNBREAKABLE)
    fireEvent.click(screen.getByRole('button', { name: 'Read all' }))
    scroll.mockRestore()

    expect(screen.getByRole('button', { name: 'Show less' })).toBeTruthy()
    const style = getComputedStyle(screen.getByText(UNBREAKABLE))
    expect(['anywhere', 'break-word']).toContain(style.overflowWrap)
  })

  // The block that clamps the body is the one that carries its direction, so
  // that the lines align on the side of the language
  it('gives the box that clamps the body the direction of the text', () => {
    draw('Alice', ARABIC)

    let box: HTMLElement | null = screen.getByText(ARABIC)
    while (box && getComputedStyle(box).overflow !== 'hidden')
      box = box.parentElement

    expect(box).not.toBeNull()
    expect(box?.getAttribute('dir')).toBe('auto')
  })
})
