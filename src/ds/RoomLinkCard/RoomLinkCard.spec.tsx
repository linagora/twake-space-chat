/** @jest-environment jsdom */
// Clément, 2026-12-03: a link to a room shows a card of the room: avatar,
// name, « kind · N members », its topic cut at two lines, and one button.
// The card is not a button that holds a button.
import { fireEvent, screen, within } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomLinkCard, type RoomLinkCardProps } from './RoomLinkCard'

const LABEL = 'Open the room Club'

function renderCard(overrides: Partial<RoomLinkCardProps> = {}): {
  onOpen: jest.Mock
  onAction: jest.Mock
} {
  const onOpen = jest.fn()
  const onAction = jest.fn()
  renderWithTheme(
    <RoomLinkCard
      label={LABEL}
      avatar={<span data-testid="an-avatar" />}
      name="Club"
      details="Channel · 12 members"
      topic="Where the club meets."
      actionLabel="Join"
      onAction={onAction}
      onOpen={onOpen}
      {...overrides}
    />
  )
  return { onOpen, onAction }
}

const card = (): HTMLElement => screen.getByTestId('room-link-card')

describe('RoomLinkCard', () => {
  it('shows the avatar, the name, the kind and members, the topic and one button', () => {
    renderCard()

    const inside = within(card())
    expect(inside.getByTestId('an-avatar')).toBeTruthy()
    expect(inside.getByText('Club')).toBeTruthy()
    expect(inside.getByText('Channel · 12 members')).toBeTruthy()
    expect(inside.getByText('Where the club meets.')).toBeTruthy()
    expect(inside.getByTestId('room-link-card-action').textContent).toBe('Join')
  })

  it('cuts the topic at two lines', () => {
    renderCard({ topic: 'a long topic '.repeat(80) })

    expect(
      getComputedStyle(
        screen.getByTestId('room-link-card-topic')
      ).getPropertyValue('-webkit-line-clamp')
    ).toBe('2')
  })

  it('shows no topic line without a topic', () => {
    renderCard({ topic: undefined })

    expect(screen.queryByTestId('room-link-card-topic')).toBeNull()
  })

  it('names its button by its visible label', () => {
    renderCard()

    expect(screen.getByRole('button', { name: 'Join' })).toBeTruthy()
  })

  it('acts on the button without opening the room', () => {
    const { onOpen, onAction } = renderCard()

    fireEvent.click(screen.getByRole('button', { name: 'Join' }))

    expect(onAction).toHaveBeenCalledTimes(1)
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('opens the room on a click on the card outside the button', () => {
    const { onOpen, onAction } = renderCard()

    fireEvent.click(screen.getByText('Club'))

    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(onAction).not.toHaveBeenCalled()
  })

  it('can be opened from the keyboard, by a button named after the room', () => {
    const { onOpen } = renderCard()

    fireEvent.click(screen.getByRole('button', { name: LABEL }))

    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('never holds a button in a button', () => {
    renderCard()

    for (const button of within(card()).getAllByRole('button')) {
      expect(button.querySelector('button, [role="button"], a')).toBeNull()
    }
  })

  it('shows a disabled button, for a request sent', () => {
    const { onAction } = renderCard({
      actionLabel: 'Request sent',
      isActionDisabled: true
    })

    const button = screen.getByRole('button', { name: 'Request sent' })
    expect((button as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(button)
    expect(onAction).not.toHaveBeenCalled()
  })

  it('shows no button without an action label (a private room)', () => {
    renderCard({ actionLabel: undefined, onAction: undefined })

    expect(screen.queryByTestId('room-link-card-action')).toBeNull()
  })

  it('keeps the card whole when the button is busy', () => {
    renderCard({ isActionDisabled: true })

    expect(
      screen.getByTestId<HTMLButtonElement>('room-link-card-action').disabled
    ).toBe(true)
    expect(card()).toBeTruthy()
  })
})
