/** @jest-environment jsdom */
// Meeting card v2 (Clément, 2026-11-20, after the preview of Calendar): the
// people a meeting invites answer it from the card. A reader whose own
// Matrix id is among its attendees, and who did not send it, gets « Yes » /
// « No » (orchestrator, 2026-11-20: the key names people by their Matrix id,
// never their address; no lookup of the reader in ToM). A click opens the
// event in Twake Calendar, a cozy-stack intent (`OPEN
// io.cozy.calendar.events`, data `{ uid, partstat }`) shown in the intent
// dialog of Chat as « Schedule a meeting » shows its form, which sends that
// answer and shows every reply. When Calendar cannot show it (no OPEN
// intent, a failure, a refused sign-in), the event page of Calendar opens
// in a tab, where the reader answers, as « Schedule a meeting » falls back
// to `/newEvent`. The answer is not marked on the card: it would live in
// this page only, gone at the next load. Without the stack of the
// workplace, no answer: the link to Calendar stays, as today.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { I18nProvider } from '@/app/i18n'
import { type SupportedLanguage } from '@/app/languages'
import { type MeetingPartstat } from '@/application/ports/MeetingScheduler'
import { type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryMeetingScheduler } from '@/test/fakes/InMemoryMeetingScheduler'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { renderInChatApp } from '@/test/renderInChatApp'
import { stubTabs } from '@/test/stubTabs'
import { withToasts } from '@/test/withToasts'

import { MessageItem } from './MessageItem'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))

const ROOM = '!r'
/** The reader: the user of `renderInChatApp`. */
const READER = '@a:localhost'
const BOB = '@bob:twake.test'
const CALENDAR = 'https://twake.test/calendar'
const EVENT = 'https://twake.test/calendar/events/uid-1'

const YES = 'Yes'
const NO = 'No'
const SEE = 'See in your Calendar'
const UNAVAILABLE = 'Twake Calendar could not open here.'
/** The link of the notice when a tab is refused; the card has its own. */
const OPEN_CALENDAR = 'Open Twake Calendar'
const noticeLink = (): HTMLElement | null =>
  screen.queryByRole('link', { name: OPEN_CALENDAR })

/** The meeting a message carries: its attendees by their Matrix id. */
type AnnouncedMeeting = NonNullable<Message['calendarEvent']>

/** Bob's meeting: Bob, the organizer, and the reader. */
const MEETING: AnnouncedMeeting = {
  uid: 'uid-1',
  title: 'Sprint review',
  start: '2026-11-12T09:00:00Z',
  end: '2026-11-12T10:00:00Z',
  allDay: false,
  timeZone: 'Europe/Paris',
  videoConferenceUrl: null,
  url: EVENT,
  attendees: [
    { userId: BOB, name: 'Bob Martin' },
    { userId: READER, name: 'Alice Martin' }
  ]
}

interface Seed {
  meeting?: Partial<AnnouncedMeeting>
  /** The reader sent it: the organizer. */
  isOwn?: boolean
  lang?: SupportedLanguage
  /** The stack of the workplace; null: none (no Calendar intent). */
  scheduler?: InMemoryMeetingScheduler | null
}

interface Answer {
  scheduler: InMemoryMeetingScheduler
  analytics: InMemoryAnalytics
}

/**
 * Bob's meeting in the conversation of the reader. No ToM: who is invited
 * is read from the message alone.
 */
function renderAnswer({
  meeting = {},
  isOwn = false,
  lang = 'en',
  scheduler = new InMemoryMeetingScheduler()
}: Seed = {}): Answer {
  const message: Message = aMessage({
    id: '$m',
    senderId: isOwn ? READER : BOB,
    senderName: isOwn ? 'Alice Martin' : 'Bob',
    isOwn,
    text: '📅 Sprint review',
    calendarEvent: { ...MEETING, ...meeting }
  })
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM })],
    messages: { [ROOM]: [message] }
  })
  const analytics = new InMemoryAnalytics()
  renderInChatApp(
    <I18nProvider lang={lang}>
      {withToasts(
        <MessageItem
          roomId={ROOM}
          message={message}
          isFirstOfGroup
          isLastOfGroup
        />
      )}
    </I18nProvider>,
    repository,
    new InMemoryRoomManagement(),
    { twakeCalendarUrl: CALENDAR },
    { analytics, ...(scheduler ? { meetingScheduler: scheduler } : {}) }
  )
  // The tests that give none never read it
  return {
    scheduler: scheduler ?? new InMemoryMeetingScheduler(),
    analytics
  }
}

/** The message, once its card shows. */
async function shownMessage(): Promise<HTMLElement> {
  await screen.findByTestId('meeting-card')
  return screen.getByTestId('message')
}

/** Lets a late answer, tab or button, if any, come. */
const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 50))
  })

/** The reader answers from the card; the dialog of Calendar opens. */
async function answer(label: string): Promise<HTMLElement> {
  const message = await shownMessage()
  fireEvent.click(await within(message).findByRole('button', { name: label }))
  return screen.findByRole('dialog')
}

/** The reader answers, and Calendar is asked for the event. */
async function answered(
  scheduler: InMemoryMeetingScheduler,
  label = YES
): Promise<void> {
  await answer(label)
  await waitFor(() => {
    expect(scheduler.opened).toHaveLength(1)
  })
}

/** What Calendar does, and what Chat does of it. */
const fromCalendar = (step: () => void): Promise<void> =>
  act(async () => {
    step()
    await Promise.resolve()
  })

const isClosed = async (): Promise<void> => {
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull()
  })
}

/** A click beside the dialog, on its backdrop. */
function clickBeside(dialog: HTMLElement): void {
  const beside = dialog.closest('.MuiDialog-container')
  if (!beside) throw new Error('No backdrop')
  fireEvent.mouseDown(beside)
  fireEvent.click(beside)
}

/** The answers of the reader tracked, in order. */
const answersTracked = (analytics: InMemoryAnalytics): unknown[] =>
  analytics.events.filter(event => event.name === 'meeting_answer_opened')

describe('answering a meeting of Twake Calendar from its card', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  describe('who is offered Yes and No', () => {
    // No ToM in these tests: the Matrix id in the message is enough
    it('offers Yes and No to a reader the meeting invites by their Matrix id', async () => {
      renderAnswer()

      const message = await shownMessage()
      expect(
        await within(message).findByRole('button', { name: YES })
      ).toBeTruthy()
      expect(within(message).getByRole('button', { name: NO })).toBeTruthy()
      // The event in Calendar stays
      expect(within(message).getByRole('link', { name: SEE })).toBeTruthy()
    })

    // Design « B modified »: « Yes | No », one group of two halves, named
    // for screen readers (its words are not pinned: open question)
    it.each([
      ['en', [YES, NO]],
      ['fr', ['Oui', 'Non']]
    ] as const)(
      'offers them as one group of two buttons, named (%s)',
      async (lang, labels) => {
        renderAnswer({ lang })

        const message = await shownMessage()
        const group = await within(message).findByRole('group', {
          name: /\S/
        })
        expect(
          within(group)
            .getAllByRole('button')
            .map(button => button.textContent)
        ).toEqual(labels)
      }
    )

    it('offers them in the language of the reader', async () => {
      renderAnswer({ lang: 'fr' })

      const message = await shownMessage()
      expect(
        await within(message).findByRole('button', { name: 'Oui' })
      ).toBeTruthy()
      expect(within(message).getByRole('button', { name: 'Non' })).toBeTruthy()
    })

    it('offers no answer to the organizer, who sent it', async () => {
      renderAnswer({ isOwn: true })

      const message = await shownMessage()
      await settle()
      expect(within(message).queryByRole('button', { name: YES })).toBeNull()
      expect(within(message).queryByRole('button', { name: NO })).toBeNull()
    })

    it('offers no answer to a reader the meeting does not invite', async () => {
      renderAnswer({
        meeting: {
          attendees: [
            { userId: BOB, name: 'Bob Martin' },
            { userId: '@carol:twake.test', name: 'Carol' }
          ]
        }
      })

      const message = await shownMessage()
      await settle()
      expect(within(message).queryByRole('button', { name: YES })).toBeNull()
      expect(within(message).queryByRole('button', { name: NO })).toBeNull()
    })

    // Any member writes the key: a name proves nobody
    it('offers no answer to a reader named among the attendees without their Matrix id', async () => {
      renderAnswer({
        meeting: {
          attendees: [
            { userId: BOB, name: 'Bob Martin' },
            { userId: null, name: 'Alice Martin' }
          ]
        }
      })

      const message = await shownMessage()
      await settle()
      expect(within(message).queryByRole('button', { name: YES })).toBeNull()
    })

    it('offers no answer for a meeting sent before its attendees were carried', async () => {
      renderAnswer({ meeting: { attendees: [] } })

      const message = await shownMessage()
      await settle()
      expect(within(message).queryByRole('button', { name: YES })).toBeNull()
    })

    // Calendar opens an event by its uid: a key without one reads as ''
    it('offers no answer for a meeting without its uid', async () => {
      renderAnswer({ meeting: { uid: '' } })

      const message = await shownMessage()
      await settle()
      expect(within(message).queryByRole('button', { name: YES })).toBeNull()
    })

    it('offers no answer without the stack of the workplace, only the link to Calendar', async () => {
      renderAnswer({ scheduler: null })

      const message = await shownMessage()
      await settle()
      expect(within(message).queryByRole('button', { name: YES })).toBeNull()
      expect(within(message).queryByRole('button', { name: NO })).toBeNull()
      expect(within(message).getByRole('link', { name: SEE })).toBeTruthy()
    })
  })

  describe('in Calendar, in a dialog of Chat', () => {
    it('opens the event with the answer Yes', async () => {
      const { scheduler } = renderAnswer()

      const dialog = await answer(YES)

      await waitFor(() => {
        expect(scheduler.opened).toHaveLength(1)
      })
      expect(scheduler.opened[0]).toMatchObject({
        uid: 'uid-1',
        partstat: 'ACCEPTED'
      })
      // The frame of Calendar goes inside the dialog
      expect(dialog.contains(scheduler.opened[0]?.container ?? null)).toBe(true)
      // The skeleton is the form of a new event only (CREATE)
      expect(screen.getByTestId('meeting-dialog')).toBeTruthy()
      expect(screen.queryByTestId('meeting-skeleton')).toBeNull()
    })

    // « Vérifier puis envoyer » (Clément, 2026-11-21): the uid comes from a
    // message any member writes, so Calendar checks the event it finds against
    // what the card shows before one click answers.
    it.each([YES, NO])(
      'passes the title and the start of the card, answer %s',
      async label => {
        const { scheduler } = renderAnswer()

        await answer(label)

        await waitFor(() => {
          expect(scheduler.opened).toHaveLength(1)
        })
        expect(scheduler.opened[0]).toMatchObject({
          title: 'Sprint review',
          start: '2026-11-12T09:00:00Z'
        })
      }
    )

    it('opens it with the answer No', async () => {
      const { scheduler } = renderAnswer()

      await answer(NO)

      await waitFor(() => {
        expect(scheduler.opened[0]).toMatchObject({
          uid: 'uid-1',
          partstat: 'DECLINED'
        })
      })
    })

    it.each([
      [YES, 'accepted'],
      [NO, 'declined']
    ])('tracks the answer %s, in its room', async (label, tracked) => {
      const { analytics } = renderAnswer()

      await answer(label)

      expect(answersTracked(analytics)).toEqual([
        expect.objectContaining({
          name: 'meeting_answer_opened',
          roomId: ROOM,
          answer: tracked
        })
      ])
    })

    // Nothing kept on the card: the reply lives in Calendar
    it.each([
      ['with the answer', 'ACCEPTED'],
      ['with another answer', 'DECLINED'],
      ['without an answer', null]
    ] as const)(
      'closes when Calendar closes %s, Yes and No still offered',
      async (_case, partstat: MeetingPartstat | null) => {
        const { scheduler } = renderAnswer()
        await answered(scheduler)

        await fromCalendar(() => {
          scheduler.answer(partstat)
        })

        await isClosed()
        const message = screen.getByTestId('message')
        expect(within(message).getByRole('button', { name: YES })).toBeTruthy()
        expect(within(message).getByRole('button', { name: NO })).toBeTruthy()
      }
    )

    it('closes the dialog by its close button while Calendar loads', async () => {
      const { scheduler } = renderAnswer()
      const dialog = await answer(YES)

      fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))

      await isClosed()
      expect(scheduler.stopCount).toBeGreaterThan(0)
    })

    it('closes with Escape while Calendar loads', async () => {
      const { scheduler } = renderAnswer()
      const dialog = await answer(YES)

      fireEvent.keyDown(dialog, { key: 'Escape' })

      await isClosed()
      expect(scheduler.stopCount).toBeGreaterThan(0)
    })

    it('closes by a click beside it while Calendar loads', async () => {
      const { scheduler } = renderAnswer()
      const dialog = await answer(YES)

      clickBeside(dialog)

      await isClosed()
      expect(scheduler.stopCount).toBeGreaterThan(0)
    })

    // As « Schedule a meeting » once Calendar shows its form
    // (ScheduleMeeting.spec.tsx): once Calendar shows the event and draws
    // its own close, only Calendar closes the dialog
    it('keeps it once Calendar shows the event with its own close: Escape and a click beside do nothing', async () => {
      const { scheduler } = renderAnswer()
      await answered(scheduler)
      const dialog = screen.getByRole('dialog')
      await fromCalendar(() => {
        scheduler.ready()
        scheduler.hideCross()
      })

      fireEvent.keyDown(dialog, { key: 'Escape' })
      clickBeside(dialog)
      await settle()

      expect(screen.getByRole('dialog')).toBe(dialog)
      expect(scheduler.stopCount).toBe(0)
      // Calendar's own close still ends it
      await fromCalendar(() => {
        scheduler.answer('ACCEPTED')
      })
      await isClosed()
    })

    it('hides its own close button when Calendar draws its own', async () => {
      const { scheduler } = renderAnswer()
      await answered(scheduler)
      const dialog = screen.getByRole('dialog')
      expect(within(dialog).getByRole('button', { name: 'Close' })).toBeTruthy()

      await fromCalendar(() => {
        scheduler.ready()
        scheduler.hideCross()
      })

      expect(within(dialog).queryByRole('button', { name: 'Close' })).toBeNull()
    })

    it('opens no tab when Calendar fails after the reader closed it', async () => {
      const tabs = stubTabs()
      const { scheduler } = renderAnswer()
      const dialog = await answer(YES)
      fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
      await isClosed()

      await fromCalendar(() => {
        scheduler.fail('no service for OPEN')
      })
      await settle()

      expect(tabs.opened()).toEqual([])
    })
  })

  // As « Schedule a meeting » (Clément, 2026-11-11, « Se connecter comme
  // Drive »): the click signs in to the Twake SSO, then opens
  describe('not signed in to the Twake SSO', () => {
    it('signs in first, then opens the event in the dialog', async () => {
      const scheduler = new InMemoryMeetingScheduler({ isSignedIn: false })
      renderAnswer({ scheduler })

      await answer(YES)

      expect(scheduler.signInCount).toBe(1)
      await waitFor(() => {
        expect(scheduler.opened[0]).toMatchObject({ partstat: 'ACCEPTED' })
      })
    })

    it('tracks the answer even when the sign-in fails', async () => {
      stubTabs()
      const scheduler = new InMemoryMeetingScheduler({
        isSignedIn: false,
        signIn: 'fails'
      })
      const { analytics } = renderAnswer({ scheduler })
      const message = await shownMessage()

      fireEvent.click(await within(message).findByRole('button', { name: NO }))

      expect(answersTracked(analytics)).toEqual([
        expect.objectContaining({ roomId: ROOM, answer: 'declined' })
      ])
    })
  })

  /*
   * Calendar without the OPEN intent (an old stack or Calendar), a failure,
   * or a sign-in refused (orchestrator, 2026-11-20): the event page of
   * Calendar, in a tab, where the reader answers; refused, a link to it in
   * a notice, as « Schedule a meeting » does with `/newEvent`.
   */
  describe('when Calendar cannot show the event in Chat', () => {
    it('closes the dialog and opens the event of Calendar in a tab', async () => {
      const tabs = stubTabs()
      const { scheduler } = renderAnswer()
      await answered(scheduler)

      await fromCalendar(() => {
        scheduler.fail('no service for OPEN')
      })

      await isClosed()
      await waitFor(() => {
        expect(tabs.opened()).toEqual([EVENT])
      })
    })

    it('gives a link to the event when the browser refuses the tab', async () => {
      stubTabs(true)
      const { scheduler } = renderAnswer()
      await answered(scheduler)

      await fromCalendar(() => {
        scheduler.fail('no service for OPEN')
      })

      await isClosed()
      // A tab opened without a click of the user is blocked: one click away
      await waitFor(() => {
        expect(noticeLink()).toHaveProperty('href', EVENT)
      })
      expect(screen.getByText(UNAVAILABLE)).toBeTruthy()
    })

    it.each([
      ['fails', 'fails'],
      ['leaves the page signed out', 'staysSignedOut']
    ] as const)(
      'opens the event of Calendar in a tab when the sign-in %s',
      async (_case, signIn) => {
        const tabs = stubTabs()
        const scheduler = new InMemoryMeetingScheduler({
          isSignedIn: false,
          signIn
        })
        renderAnswer({ scheduler })
        const message = await shownMessage()

        fireEvent.click(
          await within(message).findByRole('button', { name: YES })
        )

        await waitFor(() => {
          expect(tabs.opened()).toEqual([EVENT])
        })
        expect(scheduler.signInCount).toBe(1)
        expect(scheduler.opened).toHaveLength(0)
        expect(screen.queryByRole('dialog')).toBeNull()
      }
    )

    it('gives a link to the event when the sign-in fails and the browser refuses the tab', async () => {
      stubTabs(true)
      const scheduler = new InMemoryMeetingScheduler({
        isSignedIn: false,
        signIn: 'fails'
      })
      renderAnswer({ scheduler })
      const message = await shownMessage()

      fireEvent.click(await within(message).findByRole('button', { name: YES }))

      await waitFor(() => {
        expect(noticeLink()).toHaveProperty('href', EVENT)
      })
      expect(screen.getByText(UNAVAILABLE)).toBeTruthy()
    })

    it.each([
      ['has no page of the event', null],
      // Any member writes the key: a tab is opened only to Calendar
      ['names a page of another site', 'https://evil.test/events/uid-1']
    ])('says so, and opens no tab, when the meeting %s', async (_case, url) => {
      const tabs = stubTabs()
      const { scheduler } = renderAnswer({ meeting: { url } })
      await answered(scheduler)

      await fromCalendar(() => {
        scheduler.fail('no service for OPEN')
      })

      await isClosed()
      expect(await screen.findByText(UNAVAILABLE)).toBeTruthy()
      await settle()
      expect(tabs.opened()).toEqual([])
      expect(noticeLink()).toBeNull()
    })

    it('says so, and opens no tab, when the sign-in fails for a meeting without a page', async () => {
      const tabs = stubTabs()
      const scheduler = new InMemoryMeetingScheduler({
        isSignedIn: false,
        signIn: 'fails'
      })
      renderAnswer({ scheduler, meeting: { url: null } })
      const message = await shownMessage()

      fireEvent.click(await within(message).findByRole('button', { name: YES }))

      expect(await screen.findByText(UNAVAILABLE)).toBeTruthy()
      await settle()
      expect(tabs.opened()).toEqual([])
      expect(noticeLink()).toBeNull()
      expect(screen.queryByRole('dialog')).toBeNull()
    })
  })
})
