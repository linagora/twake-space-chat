/** @jest-environment jsdom */
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryScheduledMessages } from '@/test/fakes/InMemoryScheduledMessages'
import {
  aScheduled,
  freezeNow,
  HOUR,
  NOW,
  pickMoment,
  renderScheduling,
  ROOM,
  translate,
  whenField,
  type SchedulingScreen
} from '@/test/scheduling'

import { ScheduledMessagesView } from './ScheduledMessagesView'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: translate, lang: 'en' })
}))

const DEC_1 = Date.UTC(2026, 11, 1, 14, 30)

/** « in an hour » (11:00 UTC today) then « this afternoon » (15:00). */
const open = (): SchedulingScreen => {
  const server = new InMemoryScheduledMessages({ maxDelayMs: 30 * 24 * HOUR })
  server.seed(aScheduled({ id: 'old-1', text: 'in an hour' }))
  server.seed(
    aScheduled({ id: 'old-2', text: 'this afternoon', sendAt: NOW + 5 * HOUR })
  )
  return renderScheduling(
    <ScheduledMessagesView roomId={ROOM} onBack={() => undefined} />,
    server
  )
}

const texts = (): string[] =>
  screen
    .queryAllByTestId('scheduled-message')
    .map(item => within(item).getByTestId('scheduled-text').textContent)

/** Presses an action of the message that shows `text`. */
const press = async (text: string, action: string): Promise<void> => {
  const item = (await screen.findAllByTestId('scheduled-message')).find(found =>
    found.textContent.includes(text)
  )
  if (!item) throw new Error(`No scheduled message « ${text} »`)
  fireEvent.click(within(item).getByRole('button', { name: action }))
}
const inDialog = async (name: string): Promise<HTMLElement> =>
  within(await screen.findByRole('dialog')).getByRole('button', { name })
const names = ({ analytics }: SchedulingScreen): string[] =>
  analytics.events.map(event => event.name)

beforeEach(() => {
  freezeNow()
})
afterEach(() => {
  jest.useRealTimers()
})

// Issue #1185: the sender can edit the content, change the time, send now or
// cancel a scheduled message; the view updates after each, and a failure
// leaves the message as it was.
describe('acting on a scheduled message from its view (#1185)', () => {
  it('cancels a message: it leaves the list, never sent', async () => {
    const view = open()

    await press('in an hour', 'chat.scheduledCancel')

    await waitFor(() => {
      expect(texts()).toEqual(['this afternoon'])
    })
    expect(view.server.cancelled).toEqual(['old-1'])
    expect(view.server.delivered).toEqual([])
    expect(names(view)).toContain('scheduled_message_cancelled')
  })

  it('says nothing is scheduled once the last one is cancelled', async () => {
    open()

    await press('in an hour', 'chat.scheduledCancel')
    await waitFor(() => {
      expect(texts()).toEqual(['this afternoon'])
    })
    await press('this afternoon', 'chat.scheduledCancel')

    expect(await screen.findByText('chat.scheduledEmpty')).toBeTruthy()
    expect(texts()).toEqual([])
  })

  it('sends a message now: delivered once, and off the list', async () => {
    const view = open()

    await press('this afternoon', 'chat.scheduledSendNow')

    await waitFor(() => {
      expect(texts()).toEqual(['in an hour'])
    })
    expect(view.server.delivered.map(sent => sent.text)).toEqual([
      'this afternoon'
    ])
    expect(names(view)).toContain('scheduled_message_sent_now')
  })

  it.each([
    ['chat.scheduledCancel', 'scheduled_message_cancelled'],
    ['chat.scheduledSendNow', 'scheduled_message_sent_now']
  ])(
    'keeps the message and shows an error toast when %s fails',
    async (action, event) => {
      const view = open()
      await screen.findAllByTestId('scheduled-message')
      view.server.failUpdatingWith('request_failed')

      await press('in an hour', action)

      const failed = await screen.findByTestId('scheduled-failed-toast')
      expect(within(failed).getByTestId('toast-close')).toBeTruthy()
      expect(texts()).toEqual(['in an hour', 'this afternoon'])
      expect(view.server.scheduled).toHaveLength(2)
      expect(names(view)).not.toContain(event)
    }
  )

  it('edits the words of a message, which keeps its time and its place', async () => {
    const view = open()
    await press('in an hour', 'chat.scheduledEdit')
    const input = within(await screen.findByRole('dialog')).getByRole(
      'textbox',
      {
        name: /chat\.scheduledEditText/
      }
    )
    expect((input as HTMLTextAreaElement).value).toBe('in an hour')

    fireEvent.change(input, { target: { value: 'in sixty minutes' } })
    fireEvent.click(await inDialog('chat.scheduledSave'))

    await waitFor(() => {
      expect(texts()).toEqual(['in sixty minutes', 'this afternoon'])
    })
    expect(view.server.scheduled).toHaveLength(2)
    expect(view.server.scheduled).toContainEqual(
      expect.objectContaining({ text: 'in sixty minutes', sendAt: NOW + HOUR })
    )
    expect(view.server.cancelled).toEqual(['old-1'])
    expect(names(view)).toContain('scheduled_message_edited')
    expect(JSON.stringify(view.analytics.events)).not.toContain('sixty')
  })

  it('leaves the message as it was when the edit is cancelled or emptied', async () => {
    const view = open()
    await press('in an hour', 'chat.scheduledEdit')
    const input = within(await screen.findByRole('dialog')).getByRole(
      'textbox',
      {
        name: /chat\.scheduledEditText/
      }
    )

    fireEvent.change(input, { target: { value: '   ' } })
    fireEvent.click(await inDialog('chat.scheduledSave'))
    fireEvent.click(await inDialog('common.cancel'))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(texts()).toEqual(['in an hour', 'this afternoon'])
    expect(view.server.cancelled).toEqual([])
  })

  it('keeps the old words and shows an error toast when the edit fails', async () => {
    const view = open()
    await press('in an hour', 'chat.scheduledEdit')
    const input = within(await screen.findByRole('dialog')).getByRole(
      'textbox',
      {
        name: /chat\.scheduledEditText/
      }
    )
    view.server.failSchedulingWith('too_many')

    fireEvent.change(input, { target: { value: 'new words' } })
    fireEvent.click(await inDialog('chat.scheduledSave'))

    expect(await screen.findByTestId('scheduled-failed-toast')).toBeTruthy()
    expect(view.server.scheduled.map(message => message.text)).toEqual([
      'in an hour',
      'this afternoon'
    ])
    expect(view.server.cancelled).toEqual([])
  })

  it('changes the time of a message from its current one: it moves to its new day', async () => {
    const view = open()
    await press('in an hour', 'chat.scheduledChangeTime')
    await screen.findByRole('dialog')
    // The picker opens on the moment it is due, future moments only
    expect(whenField().value).toBe('2026-11-20T11:00')
    expect(whenField().type).toBe('datetime-local')

    pickMoment('2026-12-01T14:30')
    fireEvent.click(await inDialog('chat.scheduleConfirm'))

    await waitFor(() => {
      expect(texts()).toEqual(['this afternoon', 'in an hour'])
    })
    expect(screen.getAllByTestId('scheduled-day')).toHaveLength(2)
    expect(view.server.scheduled).toContainEqual(
      expect.objectContaining({ text: 'in an hour', sendAt: DEC_1 })
    )
    expect(view.server.cancelled).toEqual(['old-1'])
    expect(names(view)).toContain('scheduled_message_rescheduled')
  })

  it('keeps the old time on a past moment, and on Cancel', async () => {
    const view = open()
    await press('in an hour', 'chat.scheduledChangeTime')
    await screen.findByRole('dialog')

    pickMoment('2026-11-20T09:00')
    fireEvent.click(await inDialog('chat.scheduleConfirm'))
    fireEvent.click(await inDialog('common.cancel'))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(view.server.scheduled.map(message => message.sendAt)).toEqual([
      NOW + HOUR,
      NOW + 5 * HOUR
    ])
    expect(view.server.cancelled).toEqual([])
  })

  it('keeps the old time and says the longest delay when the new one is too far', async () => {
    const view = open()
    await press('in an hour', 'chat.scheduledChangeTime')
    await screen.findByRole('dialog')

    pickMoment('2027-06-01T09:00')
    fireEvent.click(await inDialog('chat.scheduleConfirm'))

    const failed = await screen.findByTestId('schedule-failed-toast')
    expect(failed.textContent).toContain('chat.scheduleTooLong')
    expect(view.server.scheduled.map(message => message.sendAt)).toEqual([
      NOW + HOUR,
      NOW + 5 * HOUR
    ])
    expect(view.server.cancelled).toEqual([])
  })
})
