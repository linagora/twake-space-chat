/** @jest-environment jsdom */
// The card of a meeting of Twake Calendar in a message (Dxxx, Figma
// « Calendar / Event Invitation Card », Created): a date tile, the title,
// when it is, and its links. What it says comes in its props; which label a
// link gets is decided by the screen (MessageItem.meeting.spec.tsx).
import { fireEvent, screen } from '@testing-library/react'
import { type ComponentProps } from 'react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { MeetingCard } from './MeetingCard'

const VIDEO = 'https://meet.twake.test/abc-defg-hij'
const EVENT = 'https://twake.test/calendar/events/uid-1'

type Props = ComponentProps<typeof MeetingCard>

function renderCard(overrides: Partial<Props> = {}): {
  onCopy: jest.Mock
} {
  const onCopy = jest.fn()
  renderWithTheme(
    <MeetingCard
      title="Sprint review"
      month="Nov"
      day="12"
      whenLabel="When"
      when="Thursday, November 12, 2026, 9:00 – 10:00 AM UTC"
      video={{
        href: VIDEO,
        label: 'Join the video conference',
        copyLabel: 'Copy link',
        onCopy
      }}
      calendar={{ href: EVENT, label: 'See in your Calendar' }}
      {...overrides}
    />
  )
  return { onCopy }
}

describe('MeetingCard', () => {
  it('shows the day of the meeting, its title and when it is', () => {
    renderCard()

    // The tile: its month and its day, each its own words
    expect(screen.getByText('Nov')).toBeTruthy()
    expect(screen.getByText('12')).toBeTruthy()
    expect(screen.getByText('Sprint review')).toBeTruthy()
    expect(screen.getByText(/^When/)).toBeTruthy()
    expect(
      screen.getByText('Thursday, November 12, 2026, 9:00 – 10:00 AM UTC', {
        exact: false
      })
    ).toBeTruthy()
  })

  it('joins the video conference in another tab', () => {
    renderCard()

    const join = screen.getByRole('link', { name: 'Join the video conference' })
    expect(join.getAttribute('href')).toBe(VIDEO)
    expect(join.getAttribute('target')).toBe('_blank')
    expect(join.getAttribute('rel')).toContain('noopener')
  })

  it('copies the link of the video conference from a button named by its tooltip', () => {
    const { onCopy } = renderCard()

    const copy = screen.getByRole('button', { name: 'Copy link' })
    // ds/IconAction: the name in a tooltip, never in a native title
    expect(copy.getAttribute('title')).toBeNull()
    fireEvent.click(copy)

    expect(onCopy).toHaveBeenCalledTimes(1)
  })

  it('leaves the join to the screen when it takes it (inside Twake Space)', () => {
    const onJoinClick = jest.fn(() => true)
    renderCard({ onJoinClick })

    const isFollowed = fireEvent.click(
      screen.getByRole('link', { name: 'Join the video conference' })
    )

    expect(onJoinClick).toHaveBeenCalledWith(VIDEO)
    expect(isFollowed).toBe(false)
  })

  it('follows the link when the screen does not take the join', () => {
    const onJoinClick = jest.fn(() => false)
    renderCard({ onJoinClick })

    const isFollowed = fireEvent.click(
      screen.getByRole('link', { name: 'Join the video conference' })
    )

    expect(onJoinClick).toHaveBeenCalledWith(VIDEO)
    expect(isFollowed).toBe(true)
  })

  it('opens the event in Calendar in another tab', () => {
    renderCard()

    const calendar = screen.getByRole('link', { name: 'See in your Calendar' })
    expect(calendar.getAttribute('href')).toBe(EVENT)
    expect(calendar.getAttribute('target')).toBe('_blank')
    expect(calendar.getAttribute('rel')).toContain('noopener')
  })

  it('offers neither the join nor its copy without a video conference', () => {
    renderCard({ video: null })

    expect(
      screen.queryByRole('link', { name: 'Join the video conference' })
    ).toBeNull()
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull()
    expect(
      screen.getByRole('link', { name: 'See in your Calendar' })
    ).toBeTruthy()
  })

  it('offers no link to Calendar for a meeting without one', () => {
    renderCard({ calendar: null })

    expect(
      screen.queryByRole('link', { name: 'See in your Calendar' })
    ).toBeNull()
    expect(
      screen.getByRole('link', { name: 'Join the video conference' })
    ).toBeTruthy()
  })

  it('keeps the whole of a long title', () => {
    const title = 'Quarterly planning of the whole platform team '.repeat(4)
    renderCard({ title })

    expect(screen.getByTestId('meeting-card').textContent).toContain(
      title.trim()
    )
  })
})
