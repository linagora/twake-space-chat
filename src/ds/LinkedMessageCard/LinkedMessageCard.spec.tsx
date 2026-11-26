/** @jest-environment jsdom */
// Clément, 2026-11-26 (« option A »): a link to a message shows as a quote
// card of that message: avatar and name of its sender, the room, the date,
// its text cut at 3 lines, a small square thumbnail when it has a file. A
// click opens the message. A deleted message keeps who, where and when.
import { fireEvent, screen, within } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import {
  LinkedMessageCard,
  type LinkedMessageCardProps
} from './LinkedMessageCard'

const LABEL = 'Open the message of Bob in Design'

function renderCard(overrides: Partial<LinkedMessageCardProps> = {}): {
  onOpen: jest.Mock
} {
  const onOpen = jest.fn()
  renderWithTheme(
    <LinkedMessageCard
      label={LABEL}
      avatar={<span data-testid="an-avatar" />}
      senderName="Bob"
      roomName="Design"
      date="14 March 2025"
      text="The mockups are ready for review."
      onOpen={onOpen}
      {...overrides}
    />
  )
  return { onOpen }
}

const card = (): HTMLElement => screen.getByRole('button', { name: LABEL })

describe('LinkedMessageCard', () => {
  it('shows who wrote the message, where, when and what, in one button', () => {
    renderCard()

    expect(card().getAttribute('data-testid')).toBe('linked-message')
    const inside = within(card())
    expect(inside.getByTestId('an-avatar')).toBeTruthy()
    expect(inside.getByText('Bob')).toBeTruthy()
    expect(inside.getByText('Design')).toBeTruthy()
    expect(inside.getByText('14 March 2025')).toBeTruthy()
    expect(inside.getByText('The mockups are ready for review.')).toBeTruthy()
  })

  it('cuts the text at three lines', () => {
    renderCard({ text: 'a long message '.repeat(80) })

    expect(
      getComputedStyle(
        screen.getByTestId('linked-message-text')
      ).getPropertyValue('-webkit-line-clamp')
    ).toBe('3')
  })

  it('opens the message on a click', () => {
    const { onOpen } = renderCard()

    fireEvent.click(card())

    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('is reached and pressed from the keyboard, as any button', () => {
    renderCard()

    expect(card().tagName).toBe('BUTTON')
    expect(card().getAttribute('tabindex')).not.toBe('-1')
    expect(card().hasAttribute('disabled')).toBe(false)
  })

  it('shows the thumbnail of the file of the message in a small square', () => {
    renderCard({
      thumbnail: <img data-testid="a-picture" alt="" src="blob:p" />
    })

    const thumbnail = screen.getByTestId('linked-message-thumbnail')
    expect(within(card()).getByTestId('a-picture')).toBeTruthy()
    expect(within(thumbnail).getByTestId('a-picture')).toBeTruthy()
    const box = getComputedStyle(thumbnail)
    expect(box.width).toBe(box.height)
    expect(parseInt(box.width, 10)).toBeGreaterThan(0)
    expect(parseInt(box.width, 10)).toBeLessThanOrEqual(64)
  })

  it('keeps no room for a thumbnail when the message has no file', () => {
    renderCard()

    expect(screen.queryByTestId('linked-message-thumbnail')).toBeNull()
  })

  it('says a deleted message is deleted, still with its sender, room and date', () => {
    renderCard({ isDeleted: true, text: 'Message deleted' })

    const inside = within(card())
    expect(inside.getByText('Bob')).toBeTruthy()
    expect(inside.getByText('Design')).toBeTruthy()
    expect(inside.getByText('14 March 2025')).toBeTruthy()
    expect(inside.getByText('Message deleted')).toBeTruthy()
  })
})
