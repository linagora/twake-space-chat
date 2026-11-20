/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryScheduledMessages } from '@/test/fakes/InMemoryScheduledMessages'
import {
  aScheduled,
  freezeNow,
  HOUR,
  NOW,
  OTHER_ROOM,
  renderScheduling,
  ROOM,
  translate,
  type SchedulingScreen
} from '@/test/scheduling'

import { ScheduledMessagesView } from './ScheduledMessagesView'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: translate, lang: 'en' })
}))

const DEC_1 = Date.UTC(2026, 11, 1, 14, 30)

const open = (
  server: InMemoryScheduledMessages
): SchedulingScreen & { onBack: jest.Mock } => {
  const onBack = jest.fn()
  return {
    ...renderScheduling(
      <ScheduledMessagesView roomId={ROOM} onBack={onBack} />,
      server
    ),
    onBack
  }
}

/** Two messages today (11:00 and 15:00 UTC) and one on 1 December, out of order. */
const threeMessages = (): InMemoryScheduledMessages => {
  const server = new InMemoryScheduledMessages()
  server.seed(aScheduled({ text: 'in December', sendAt: DEC_1 }))
  server.seed(aScheduled({ text: 'this afternoon', sendAt: NOW + 5 * HOUR }))
  server.seed(aScheduled({ text: 'in an hour', sendAt: NOW + HOUR }))
  server.seed(aScheduled({ roomId: OTHER_ROOM, text: 'of another room' }))
  return server
}

const items = (): Promise<HTMLElement[]> =>
  screen.findAllByTestId('scheduled-message')
const texts = (): string[] =>
  screen
    .queryAllByTestId('scheduled-message')
    .map(item => within(item).getByTestId('scheduled-text').textContent)

beforeEach(() => {
  freezeNow()
})
afterEach(() => {
  jest.useRealTimers()
})

// Issue #1185: the view of the messages the sender scheduled in this room,
// opened by the button of the composer. It reads the server.
describe('the scheduled messages of a room (#1185)', () => {
  it('lists those of this room alone, the next to go first', async () => {
    open(threeMessages())
    await items()

    expect(texts()).toEqual(['in an hour', 'this afternoon', 'in December'])
    expect(screen.queryByText('of another room')).toBeNull()
  })

  it('groups them by day of delivery, each day under its date', async () => {
    open(threeMessages())
    await items()

    const days = screen.getAllByTestId('scheduled-day')
    expect(days).toHaveLength(2)
    const [today, december] = days as [HTMLElement, HTMLElement]
    expect(within(today).getAllByTestId('scheduled-message')).toHaveLength(2)
    expect(within(december).getAllByTestId('scheduled-message')).toHaveLength(1)
    expect(within(december).getByRole('heading').textContent).toMatch(
      /Dec|\b12\b/
    )
    expect(within(today).getByRole('heading').textContent).not.toBe(
      within(december).getByRole('heading').textContent
    )
  })

  // The time is read on the clock of the device: UTC under jest, which
  // takes no other zone from a spec (a second zone is not covered here)
  it('shows each message with its words and the time it goes, in the zone of the device', async () => {
    open(threeMessages())
    const [first, , last] = await items()

    expect(first?.textContent).toContain('in an hour')
    expect(first?.textContent).toMatch(/11:00/)
    expect(last?.textContent).toContain('in December')
    expect(last?.textContent).toMatch(/2:30\s?PM|14:30/)
  })

  it('has a title, and a way back to the conversation', async () => {
    const { onBack } = open(threeMessages())
    await items()

    expect(
      screen.getByRole('heading', { name: 'chat.scheduledMessages' })
    ).toBeTruthy()
    const back = screen.getByRole('button', { name: 'common.back' })
    expect(back.getAttribute('data-testid')).toBe('scheduled-back')
    fireEvent.click(back)

    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('offers Edit, Change time, Send now and Cancel on each message', async () => {
    open(threeMessages())

    for (const item of await items()) {
      for (const [name, id] of [
        ['chat.scheduledEdit', 'scheduled-edit'],
        ['chat.scheduledChangeTime', 'scheduled-reschedule'],
        ['chat.scheduledSendNow', 'scheduled-send-now'],
        ['chat.scheduledCancel', 'scheduled-cancel']
      ] as const) {
        expect(
          within(item).getByRole('button', { name }).getAttribute('data-testid')
        ).toBe(id)
      }
    }
  })

  it('says it is loading while the server has not answered, then lists', async () => {
    const server = threeMessages()
    const release = server.holdListing()
    open(server)

    expect(await screen.findByRole('progressbar')).toBeTruthy()
    expect(screen.queryByText('chat.scheduledEmpty')).toBeNull()
    expect(screen.getByRole('button', { name: 'common.back' })).toBeTruthy()
    release()

    expect(await items()).toHaveLength(3)
    expect(screen.queryByRole('progressbar')).toBeNull()
  })

  it('says so when nothing is scheduled, the way back still there', async () => {
    const { onBack } = open(new InMemoryScheduledMessages())

    expect(await screen.findByText('chat.scheduledEmpty')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'common.back' }))

    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('says the list could not be read, and reads it again on Retry', async () => {
    const server = threeMessages()
    // The screens read again by themselves a few times: fail them all
    server.failListing(1000)
    open(server)

    expect(
      await screen.findByText('chat.scheduledLoadFailed', undefined, {
        timeout: 10_000
      })
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: 'common.back' })).toBeTruthy()
    server.failListing(0)
    fireEvent.click(screen.getByRole('button', { name: 'common.retry' }))

    expect(await items()).toHaveLength(3)
    expect(screen.queryByText('chat.scheduledLoadFailed')).toBeNull()
  })

  it('reads the list again when a message of the room arrives: one delivered meanwhile is gone', async () => {
    const server = new InMemoryScheduledMessages()
    const id = server.seed(aScheduled({ text: 'due now' }))
    server.seed(aScheduled({ text: 'due later', sendAt: NOW + 2 * HOUR }))
    const { repository } = open(server)
    await items()

    server.deliver(id)
    act(() => {
      repository.notifyChange([{ kind: 'timeline', roomId: ROOM }])
    })

    await waitFor(() => {
      expect(texts()).toEqual(['due later'])
    })
  })

  it('shows a message scheduled from another device the next time it reads', async () => {
    const server = new InMemoryScheduledMessages()
    server.seed(aScheduled({ text: 'from here' }))
    const { repository } = open(server)
    await items()

    server.seed(aScheduled({ text: 'from my phone', sendAt: NOW + 2 * HOUR }))
    act(() => {
      repository.notifyChange([{ kind: 'timeline', roomId: ROOM }])
    })

    await waitFor(() => {
      expect(texts()).toEqual(['from here', 'from my phone'])
    })
  })

  // Encryption turned on after the schedule: the message would go out in
  // the clear at its time, so the sender must still see it and take it back
  it('still lists a message scheduled before the room was encrypted, and cancels it', async () => {
    const server = new InMemoryScheduledMessages({ encryptedRoomIds: [ROOM] })
    const id = server.seed(aScheduled({ text: 'written in the clear' }))
    open(server)

    await items()
    expect(texts()).toEqual(['written in the clear'])
    fireEvent.click(
      screen.getByRole('button', { name: 'chat.scheduledCancel' })
    )

    expect(await screen.findByText('chat.scheduledEmpty')).toBeTruthy()
    expect(server.cancelled).toEqual([id])
    expect(server.delivered).toEqual([])
  })

  it('titles the day after today « Tomorrow »', async () => {
    const server = new InMemoryScheduledMessages()
    // Saturday 21 November, 00:30: tomorrow by the calendar, 14 h 30 away
    server.seed(aScheduled({ sendAt: NOW + 14.5 * HOUR }))
    server.seed(aScheduled({ text: 'tonight', sendAt: NOW + 13 * HOUR }))
    open(server)
    await items()

    const titles = screen
      .getAllByTestId('scheduled-day')
      .map(day => within(day).getByRole('heading').textContent)
    expect(titles).toEqual(['Today', 'Tomorrow'])
  })
})
