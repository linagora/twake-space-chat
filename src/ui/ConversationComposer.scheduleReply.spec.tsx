/** @jest-environment jsdom */
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import {
  draft,
  field,
  openPicker,
  renderScheduleComposer,
  replyBar
} from '@/test/scheduleComposer'
import { freezeNow, pickMoment, ROOM, translate } from '@/test/scheduling'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: translate, lang: 'en' })
}))

const DRAFT = 'see you at nine'
const PICKED = '2026-12-01T14:30'
const QUESTION = { id: '$question', senderName: 'Pierre', text: 'When?' }

const confirm = (dialog: HTMLElement): void => {
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'chat.scheduleConfirm' })
  )
}
/** Schedules the draft for 1 December and waits for the picker to close. */
const schedule = async (): Promise<void> => {
  const dialog = await openPicker(DRAFT)
  pickMoment(PICKED)
  confirm(dialog)
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull()
  })
}

beforeEach(() => {
  freezeNow()
})
afterEach(() => {
  jest.useRealTimers()
})

// Issue #1185: a scheduled message is the message a send would have made
// (D « Schedule message »: formatting, mentions, reply). Scheduled while
// answering, it stays an answer, and the composer is left as after a send.
describe('scheduling while answering a message (#1185)', () => {
  it('schedules the message as an answer to the message quoted', async () => {
    const { server } = renderScheduleComposer({ replyTo: QUESTION })
    expect(replyBar()).not.toBeNull()

    await schedule()

    expect(server.scheduled).toEqual([
      expect.objectContaining({
        roomId: ROOM,
        text: DRAFT,
        replyToId: QUESTION.id
      })
    ])
  })

  it('takes the reply bar away once scheduled, as after a send', async () => {
    const { server } = renderScheduleComposer({ replyTo: QUESTION })

    await schedule()

    expect(server.scheduled).toHaveLength(1)
    expect(replyBar()).toBeNull()
  })

  it('answers nothing when no message was quoted', async () => {
    const { server } = renderScheduleComposer()

    await schedule()

    expect(server.scheduled).toEqual([
      expect.objectContaining({ text: DRAFT, replyToId: null })
    ])
  })

  it('keeps the reply bar and the draft while the picker is open and on Cancel', async () => {
    const { server } = renderScheduleComposer({ replyTo: QUESTION })
    const dialog = await openPicker(DRAFT)
    expect(replyBar()).not.toBeNull()

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'common.cancel' })
    )

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(replyBar()).not.toBeNull()
    expect(field().textContent).toBe(DRAFT)
    expect(server.scheduled).toEqual([])
  })

  it('keeps the reply bar and the draft when the schedule fails', async () => {
    const { server } = renderScheduleComposer({ replyTo: QUESTION })
    server.failSchedulingWith('request_failed')
    const dialog = await openPicker(DRAFT)

    pickMoment(PICKED)
    confirm(dialog)

    await screen.findByTestId('schedule-failed-toast')
    expect(replyBar()).not.toBeNull()
    expect(draft()).toBe(DRAFT)
  })
})

// As after a send: the user goes on writing without a click. The composer
// takes the caret only with a mouse (a touch screen would raise its
// keyboard), which jsdom has to be told.
describe('the caret after a schedule (#1185)', () => {
  const original = window.matchMedia
  beforeEach(() => {
    window.matchMedia = ((query: string) => ({
      matches: query === '(pointer: fine)',
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined
    })) as never
  })
  afterEach(() => {
    window.matchMedia = original
  })

  it('is back in the message field once the message is scheduled', async () => {
    renderScheduleComposer({ takesCaret: true })

    await schedule()

    await waitFor(() => {
      expect(document.activeElement).toBe(field())
    })
    expect(field().textContent).toBe('')
  })

  it('is back in the message field when the picker is cancelled, the draft still there', async () => {
    renderScheduleComposer({ takesCaret: true })
    const dialog = await openPicker(DRAFT)

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'common.cancel' })
    )

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    await waitFor(() => {
      expect(document.activeElement).toBe(field())
    })
    expect(field().textContent).toBe(DRAFT)
  })
})
