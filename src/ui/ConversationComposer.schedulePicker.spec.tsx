/** @jest-environment jsdom */
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryScheduledMessages } from '@/test/fakes/InMemoryScheduledMessages'
import {
  draft,
  field,
  openPicker,
  renderScheduleComposer
} from '@/test/scheduleComposer'
import {
  freezeNow,
  HOUR,
  NOW,
  pickMoment,
  ROOM,
  translate,
  whenField
} from '@/test/scheduling'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: translate, lang: 'en' })
}))

const DRAFT = 'see you at nine'
/** Tuesday 1 December 2026, 14:30 on the device (UTC under jest). */
const PICKED = '2026-12-01T14:30'
const PICKED_AT = Date.UTC(2026, 11, 1, 14, 30)

const confirm = (dialog: HTMLElement): void => {
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'chat.scheduleConfirm' })
  )
}
const toast = (id: string): Promise<HTMLElement> => screen.findByTestId(id)

beforeEach(() => {
  freezeNow()
})
afterEach(() => {
  jest.useRealTimers()
})

// Issue #1185: « Schedule message » opens a date and time picker; the
// message is scheduled only after confirmation, the draft kept until then
// and whenever the schedule fails.
describe('the picker of « Schedule message » (#1185)', () => {
  it('asks for a date and a time in a native field, and schedules nothing yet', async () => {
    const { server, onSend } = renderScheduleComposer()

    const dialog = await openPicker(DRAFT)

    // The id is on the root of the dialog (dialogRootIds.spec), around it
    expect(screen.getByTestId('schedule-dialog').contains(dialog)).toBe(true)
    expect(whenField().type).toBe('datetime-local')
    expect(server.scheduled).toEqual([])
    expect(onSend).not.toHaveBeenCalled()
  })

  it('names the time zone of the sender', async () => {
    renderScheduleComposer()

    const dialog = await openPicker(DRAFT)

    // jest runs in UTC: the zone of the device
    expect(dialog.textContent).toContain('UTC')
  })

  it('offers no moment before now in its field', async () => {
    renderScheduleComposer()
    await openPicker(DRAFT)

    const earliest = new Date(`${whenField().min}Z`).getTime()

    expect(earliest).toBeGreaterThanOrEqual(NOW)
    expect(earliest).toBeLessThanOrEqual(NOW + 60_000)
  })

  it.each([
    ['a past moment', '2026-11-20T09:00'],
    ['the present minute', '2026-11-20T10:00'],
    ['no moment', '']
  ])(
    'schedules nothing on %s, and keeps the picker and the draft',
    async (_name, value) => {
      const { server } = renderScheduleComposer()
      const dialog = await openPicker(DRAFT)

      pickMoment(value)
      confirm(dialog)
      await new Promise(resolve => setTimeout(resolve, 50))

      expect(server.scheduled).toEqual([])
      expect(screen.getByRole('dialog')).toBeTruthy()
      expect(draft()).toBe(DRAFT)
    }
  )

  it('keeps the draft and schedules nothing on Cancel', async () => {
    const { server, onSend } = renderScheduleComposer()
    const dialog = await openPicker(DRAFT)
    pickMoment(PICKED)

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'common.cancel' })
    )

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(server.scheduled).toEqual([])
    expect(onSend).not.toHaveBeenCalled()
    expect(field().textContent).toBe(DRAFT)
  })

  it('schedules the draft for the moment picked on Confirm, and empties the composer', async () => {
    const { server, onSend } = renderScheduleComposer()
    const dialog = await openPicker(`  ${DRAFT}  `)

    pickMoment(PICKED)
    confirm(dialog)

    await waitFor(() => {
      expect(server.scheduled).toEqual([
        expect.objectContaining({
          roomId: ROOM,
          text: DRAFT,
          sendAt: PICKED_AT
        })
      ])
    })
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(field().textContent).toBe('')
    // Scheduled, not sent
    expect(onSend).not.toHaveBeenCalled()
    expect(server.delivered).toEqual([])
  })

  it('confirms with a toast that says the date and the time', async () => {
    renderScheduleComposer()
    const dialog = await openPicker(DRAFT)

    pickMoment(PICKED)
    confirm(dialog)

    const done = await toast('schedule-done-toast')
    expect(done.textContent).toContain('chat.scheduleDone')
    expect(done.textContent).toMatch(/2:30\s?PM|14:30/)
    expect(done.textContent).toMatch(/Dec|\b12\b/)
    // Information, not an error: it goes by itself
    expect(within(done).queryByTestId('toast-close')).toBeNull()
  })

  it('tracks the schedule without the words of the draft', async () => {
    const { analytics } = renderScheduleComposer()
    const dialog = await openPicker(DRAFT)

    pickMoment(PICKED)
    confirm(dialog)

    await waitFor(() => {
      expect(analytics.events).toContainEqual(
        expect.objectContaining({ name: 'message_scheduled', roomId: ROOM })
      )
    })
    expect(JSON.stringify(analytics.events)).not.toContain('nine')
  })

  it('keeps the draft and says the longest delay when the server finds the moment too far', async () => {
    const server = new InMemoryScheduledMessages({ maxDelayMs: 24 * HOUR })
    renderScheduleComposer({ server })
    const dialog = await openPicker(DRAFT)

    pickMoment(PICKED)
    confirm(dialog)

    const failed = await toast('schedule-failed-toast')
    // The sentence with the limit (`%{max}`), given as a duration to read:
    // 24 hours however the language words them, never milliseconds
    const max = /chat\.scheduleTooLongMax \{"max":"([^"]*)"\}/.exec(
      failed.textContent
    )?.[1]
    expect(max).toMatch(/^(24\s?(h|hr|hrs|hours)|1\s?day)$/)
    expect(within(failed).getByTestId('toast-close')).toBeTruthy()
    expect(server.scheduled).toEqual([])
    expect(draft()).toBe(DRAFT)
  })

  it('says the moment is too far even when the server does not say its limit', async () => {
    const { server } = renderScheduleComposer()
    server.failSchedulingWith('delay_too_long')
    const dialog = await openPicker(DRAFT)

    pickMoment(PICKED)
    confirm(dialog)

    const failed = await toast('schedule-failed-toast')
    // The sentence without a limit: none is invented
    expect(failed.textContent).toContain('chat.scheduleTooLong')
    expect(failed.textContent).not.toContain('chat.scheduleTooLongMax')
    expect(draft()).toBe(DRAFT)
  })

  it.each([
    ['at the 100 scheduled messages of the server', 'too_many'],
    ['when the request fails', 'request_failed']
  ] as const)(
    'keeps the draft and shows an error toast %s',
    async (_name, error) => {
      const { server, analytics } = renderScheduleComposer()
      server.failSchedulingWith(error)
      const dialog = await openPicker(DRAFT)

      pickMoment(PICKED)
      confirm(dialog)

      const failed = await toast('schedule-failed-toast')
      // An error stays until closed
      expect(within(failed).getByTestId('toast-close')).toBeTruthy()
      expect(server.scheduled).toEqual([])
      expect(draft()).toBe(DRAFT)
      expect(screen.queryByTestId('schedule-done-toast')).toBeNull()
      expect(analytics.events).not.toContainEqual(
        expect.objectContaining({ name: 'message_scheduled' })
      )
    }
  )

  it('can be confirmed again after a failure, with the same draft', async () => {
    const { server } = renderScheduleComposer()
    server.failSchedulingWith('request_failed')
    // The first try fails, the second goes through
    let dialog = await openPicker(DRAFT)
    pickMoment(PICKED)
    confirm(dialog)
    await toast('schedule-failed-toast')

    if (!screen.queryByRole('dialog')) dialog = await openPicker(DRAFT)
    pickMoment(PICKED)
    confirm(dialog)

    await waitFor(() => {
      expect(server.scheduled.map(message => message.text)).toEqual([DRAFT])
    })
  })
})
