/** @jest-environment jsdom */
// The card of a meeting of Twake Calendar in a message (D769, Figma
// « Calendar / Event Invitation Card », Created): a date tile, the title,
// when it is, and its links. What it says comes in its props; which label a
// link gets is decided by the screen (MessageItem.meeting.spec.tsx).
import { fireEvent, render, screen, within } from '@testing-library/react'
import { type ComponentProps, type ReactNode } from 'react'

import { Check, Cross, Icon, type IconProps } from '@linagora/twake-icons'

import { isolatesText } from '@/test/isolatesText'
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
      when="Thursday, Nov 12 · 9:00 – 10:00 AM"
      video={{
        href: VIDEO,
        label: 'Join',
        isService: true,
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
    // Design « B modified »: the short line « day · hours », no visible « When »
    expect(screen.getByText('Thursday, Nov 12 · 9:00 – 10:00 AM')).toBeTruthy()
  })

  it('joins the video conference in another tab', () => {
    renderCard()

    const join = screen.getByRole('link', { name: 'Join' })
    expect(join.getAttribute('href')).toBe(VIDEO)
    expect(join.getAttribute('target')).toBe('_blank')
    expect(join.getAttribute('rel')).toContain('noopener')
  })

  // Decision 2026-11-20: the orange join only for a link the screen vouches
  // for (the origin of Meet); any other is a plain link with its host, as
  // the Calendar link is, never a button that wraps a long host
  it('draws a link the screen does not vouch for as a plain link, never as the join', () => {
    const href = 'https://meet.twake.test.evil.test/abc'
    const { onCopy } = renderCard({
      video: {
        href,
        label: 'meet.twake.test.evil.test',
        isService: false,
        copyLabel: 'Copy link',
        onCopy: jest.fn()
      }
    })

    const link = screen.getByRole('link', {
      name: 'meet.twake.test.evil.test'
    })
    expect(link.getAttribute('href')).toBe(href)
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toContain('noopener')
    expect(screen.queryByTestId('meeting-join')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Join' })).toBeNull()
    // Its copy stays
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy()
    expect(onCopy).not.toHaveBeenCalled()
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
      screen.getByRole('link', { name: 'Join' })
    )

    expect(onJoinClick).toHaveBeenCalledWith(VIDEO)
    expect(isFollowed).toBe(false)
  })

  it('follows the link when the screen does not take the join', () => {
    const onJoinClick = jest.fn(() => false)
    renderCard({ onJoinClick })

    const isFollowed = fireEvent.click(
      screen.getByRole('link', { name: 'Join' })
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

    expect(screen.queryByRole('link', { name: 'Join' })).toBeNull()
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
    expect(screen.getByRole('link', { name: 'Join' })).toBeTruthy()
  })

  it('keeps the whole of a long title', () => {
    const title = 'Quarterly planning of the whole platform team '.repeat(4)
    renderCard({ title })

    expect(screen.getByTestId('meeting-card').textContent).toContain(
      title.trim()
    )
  })

  /*
   * Meeting card v2 (Clément, 2026-11-20, after the preview of Calendar):
   * the card shows who is invited, as avatars and « N participants ». Never
   * their replies: the card is the meeting as created, a reply given later
   * would not reach it. Each avatar is drawn by the screen, as the app draws
   * that person (MessageItem.meeting.spec.tsx); the card lays them out.
   */
  /** The avatar the screen draws for a person: here their initials. */
  const avatar = (initials: string): ReactNode => (
    <span key={initials}>{initials}</span>
  )

  it('shows the attendees as avatars and their count', () => {
    renderCard({
      attendees: {
        avatars: [avatar('AM'), avatar('CD')],
        label: '2 participants'
      }
    })

    const card = screen.getByTestId('meeting-card')
    expect(within(card).getByText('2 participants')).toBeTruthy()
    expect(within(card).getByText('AM')).toBeTruthy()
    expect(within(card).getByText('CD')).toBeTruthy()
  })

  it('shows no attendee when the meeting lists nobody', () => {
    renderCard({ attendees: { avatars: [], label: '0 participants' } })

    const card = screen.getByTestId('meeting-card')
    expect(card.textContent).not.toMatch(/participant/)
  })

  it('shows the count of a long list, with a few avatars only', () => {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
    renderCard({
      attendees: {
        avatars: letters.map(letter => avatar(`${letter}P`)),
        label: '26 participants'
      }
    })

    const card = screen.getByTestId('meeting-card')
    expect(within(card).getByText('26 participants')).toBeTruthy()
    const avatars = within(card).queryAllByText(/^[A-Z]P$/)
    expect(avatars.length).toBeGreaterThan(0)
    expect(avatars.length).toBeLessThan(letters.length)
  })

  /*
   * « Yes | No » of design « B modified »: one group of two halves, named
   * for screen readers, each half a real button. Colours are not pinned.
   */
  const answers = (onAnswer: jest.Mock): Partial<Props> => ({
    answers: {
      label: 'Will you attend?',
      yesLabel: 'Yes',
      noLabel: 'No',
      onAnswer
    }
  })

  it('offers Yes | No as one group named for screen readers, its two halves buttons', () => {
    renderCard(answers(jest.fn()))

    const group = screen.getByRole('group', { name: 'Will you attend?' })
    expect(
      within(group)
        .getAllByRole('button')
        .map(button => button.textContent)
    ).toEqual(['Yes', 'No'])
  })

  it.each([
    ['Yes', 'yes'],
    ['No', 'no']
  ])('tells the screen the answer %s', (label, answer) => {
    const onAnswer = jest.fn()
    renderCard(answers(onAnswer))

    fireEvent.click(screen.getByRole('button', { name: label }))

    expect(onAnswer).toHaveBeenCalledWith(answer)
  })

  it('offers no answer when the screen gives none', () => {
    renderCard()

    expect(screen.queryByRole('group')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Yes' })).toBeNull()
  })
})

/*
 * Redesign of the header after the Figma frame « Event card » (Bob, 2026-12-15,
 * node 44390:12286): the date icon is a white square whose top band is the
 * orange of the theme (its warning scale, #ff8f00 at 16 % in the Figma; D245:
 * a colour of the theme, never a raw hex) holding the month in its contrast text;
 * the day sits under it. The link to Calendar is in the primary (blue) colour
 * of the theme, never the orange of the old card. jsdom draws no layout: only
 * the colours of the elements are read.
 */
describe('MeetingCard, header after the Figma frame', () => {
  const isWarningScale = (value: string): boolean =>
    /^var\(--twake-palette-warning-[\w-]+\)$/.test(value)
  const NO_FILL = ['', 'transparent', 'rgba(0, 0, 0, 0)']

  /** The first ancestor of the month (itself included) with a background. */
  function bandOfMonth(): HTMLElement {
    let node: HTMLElement | null = screen.getByText('Nov')
    while (node && node.dataset.testid !== 'meeting-card') {
      const { backgroundColor } = getComputedStyle(node)
      if (!NO_FILL.includes(backgroundColor)) return node
      node = node.parentElement
    }
    throw new Error('the month has no band')
  }

  it('puts the month in the contrast text on a band of the warning (orange) colour of the theme', () => {
    renderCard()

    const band = bandOfMonth()
    expect(isWarningScale(getComputedStyle(band).backgroundColor)).toBe(true)
    expect(getComputedStyle(screen.getByText('Nov')).color).toMatch(
      /^var\(--twake-palette-warning-contrastText\)$/
    )
  })

  it('keeps the day out of the orange band, under the month', () => {
    renderCard()

    const band = bandOfMonth()
    expect(band.contains(screen.getByText('12'))).toBe(false)
    expect(
      screen.getByText('Nov').compareDocumentPosition(screen.getByText('12')) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it('draws « See in your Calendar » in the primary colour of the theme, not the orange', () => {
    renderCard()

    expect(
      getComputedStyle(
        screen.getByRole('link', { name: 'See in your Calendar' })
      ).color
    ).toBe('var(--twake-palette-primary-main)')
  })

  it('shows the zone of the meeting on its own line under the date line', () => {
    renderCard({ zone: 'Paris time (GMT+1)' })

    const when = screen.getByText('Thursday, Nov 12 · 9:00 – 10:00 AM')
    const zone = screen.getByText('Paris time (GMT+1)')
    expect(when).not.toBe(zone)
    expect(
      when.compareDocumentPosition(zone) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })
})

// D632: the title is what a user wrote in Calendar: its own direction.
describe('MeetingCard, worst-case data', () => {
  it('reads a title in Arabic from right to left', () => {
    const title = 'اجتماع مراجعة الربع السنوي'
    renderCard({ title })

    expect(isolatesText(title)).toBe(true)
  })

  // The paragraph aligns its lines on the side of its own direction
  it('gives the paragraph of the title the direction of the text, not only a span inside it', () => {
    const title = 'اجتماع مراجعة الربع السنوي'
    renderCard({ title })

    expect(screen.getByText(title).closest('p')?.getAttribute('dir')).toBe(
      'auto'
    )
  })

  // The tile grows with the text size of the settings (D261): rem, no px
  it('sizes the month and the day of the tile in rem, as the text size of the settings', () => {
    renderCard()

    expect(getComputedStyle(screen.getByText('Nov')).fontSize).toMatch(/rem$/)
    expect(getComputedStyle(screen.getByText('12')).fontSize).toMatch(/rem$/)
  })

  it('keeps a short month on one line, whatever its words (« thg 11 », « Sept. »)', () => {
    renderCard({ month: 'thg 11' })

    expect(getComputedStyle(screen.getByText('thg 11')).whiteSpace).toBe(
      'nowrap'
    )
  })
})

// Cases the mutants of the card asked for: what the reader sees or can do
describe('MeetingCard, details of its parts', () => {
  const avatar = (initials: string): ReactNode => (
    <span key={initials}>{initials}</span>
  )

  it('shows a single attendee, with their avatar and the count', () => {
    renderCard({
      attendees: { avatars: [avatar('AM')], label: '1 participant' }
    })

    const card = screen.getByTestId('meeting-card')
    expect(within(card).getByText('AM')).toBeTruthy()
    expect(within(card).getByText('1 participant')).toBeTruthy()
  })

  it('follows the join link when the screen gives no way to take it', () => {
    renderCard()

    expect(fireEvent.click(screen.getByRole('link', { name: 'Join' }))).toBe(
      true
    )
  })

  it('centres the link to Calendar under the actions, but not a plain video link', () => {
    renderCard({
      video: {
        href: 'https://other.test/room',
        label: 'other.test',
        isService: false,
        copyLabel: 'Copy link',
        onCopy: jest.fn()
      }
    })

    expect(
      getComputedStyle(
        screen.getByRole('link', { name: 'See in your Calendar' })
      ).alignSelf
    ).toBe('center')
    expect(
      getComputedStyle(screen.getByRole('link', { name: 'other.test' }))
        .alignSelf
    ).not.toBe('center')
  })

  it('stretches the join to the width left on the card', () => {
    renderCard()

    expect(
      getComputedStyle(screen.getByRole('link', { name: 'Join' })).flexGrow
    ).toBe('1')
  })

  it('separates Yes from No by a divider on the side of Yes only', () => {
    renderCard({
      answers: {
        label: 'Will you attend?',
        yesLabel: 'Yes',
        noLabel: 'No',
        onAnswer: jest.fn()
      }
    })

    const border = (name: string): string =>
      getComputedStyle(screen.getByRole('button', { name })).borderRight
    expect(border('Yes')).toContain('1px solid')
    expect(border('No')).not.toContain('1px solid')
  })

  it('draws a tick on Yes and a cross on No', () => {
    renderCard({
      answers: {
        label: 'Will you attend?',
        yesLabel: 'Yes',
        noLabel: 'No',
        onAnswer: jest.fn()
      }
    })

    const drawn = (name: string): string =>
      screen.getByRole('button', { name }).querySelector('svg')?.innerHTML ?? ''
    const alone = (icon: IconProps['icon']): string => {
      const { container } = render(<Icon icon={icon} />)
      return container.querySelector('svg')?.innerHTML ?? ''
    }
    expect(drawn('Yes')).toBe(alone(Check))
    expect(drawn('No')).toBe(alone(Cross))
    expect(alone(Check)).not.toBe(alone(Cross))
  })
})
