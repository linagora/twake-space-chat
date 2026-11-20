/** @jest-environment jsdom */
// Meeting card v2 (Clément, 2026-11-20, after the preview of Calendar): the
// people a meeting invites answer it from the card. A reader whose address
// is among its attendees, and who did not send it, gets « Yes » / « No »;
// a click opens the event in Twake Calendar, a cozy-stack intent (`OPEN
// io.cozy.calendar.events`, data `{ uid, partstat }`) shown in the intent
// dialog of Chat as « Schedule a meeting » shows its form, which sends that
// answer and shows every reply. The addresses of the reader are those ToM
// knows for them (here the fake address book, which serves `/user_info`
// and the book alike). Without the stack of the workplace, no answer: the
// link to Calendar stays, as today.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { type SupportedLanguage } from '@/app/languages'
import { type MeetingPartstat } from '@/application/ports/MeetingScheduler'
import { type Contact } from '@/domain/contact'
import { type CreatedMeeting } from '@/domain/meeting'
import { type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryMeetingScheduler } from '@/test/fakes/InMemoryMeetingScheduler'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { renderInChatApp } from '@/test/renderInChatApp'
import { withToasts } from '@/test/withToasts'

import { MessageItem } from './MessageItem'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))

const ROOM = '!r'
/** The reader: the user of `renderInChatApp`. */
const READER = '@a:localhost'
const CALENDAR = 'https://twake.test/calendar'
const EVENT = 'https://twake.test/calendar/events/uid-1'

const YES = 'Yes'
const NO = 'No'
const SEE = 'See in your Calendar'
const UNAVAILABLE = 'Twake Calendar could not open here.'

/** What ToM knows of the reader: two addresses. */
const reader: Contact = {
  userId: READER,
  displayName: 'Alice Martin',
  firstName: null,
  lastName: null,
  emails: ['alice@twake.test', 'a.martin@twake.test'],
  phones: [],
  avatarUrl: null
}

/** Bob's meeting: Bob, the organizer, and the reader. */
const MEETING: CreatedMeeting = {
  uid: 'uid-1',
  title: 'Sprint review',
  start: '2026-11-12T09:00:00Z',
  end: '2026-11-12T10:00:00Z',
  allDay: false,
  timeZone: 'Europe/Paris',
  videoConferenceUrl: null,
  url: EVENT,
  attendees: [
    { email: 'bob@twake.test', name: 'Bob Martin' },
    { email: 'alice@twake.test', name: 'Alice Martin' }
  ]
}

interface Seed {
  meeting?: Partial<CreatedMeeting>
  /** The reader sent it: the organizer. */
  isOwn?: boolean
  lang?: SupportedLanguage
  /** The stack of the workplace; null: none (no Calendar intent). */
  scheduler?: InMemoryMeetingScheduler | null
  /**
   * What ToM says of the reader: the reader's entry; `none`, no ToM;
   * `pending`, it has not answered; `fails`, it cannot answer.
   */
  tom?: 'known' | 'none' | 'pending' | 'fails'
}

/** A directory whose every read waits forever, or fails. */
function silentDirectory(outcome: 'pending' | 'fails'): InMemoryDirectory {
  const directory = new InMemoryDirectory({ contacts: [reader] })
  const read = (): Promise<never> =>
    outcome === 'pending'
      ? new Promise<never>(() => undefined)
      : Promise.reject(new Error('ToM down'))
  directory.fetchContact = read
  directory.fetchAddressBook = read
  directory.fetchContacts = read
  return directory
}

/** Bob's meeting in the conversation of the reader. */
function renderAnswer({
  meeting = {},
  isOwn = false,
  lang = 'en',
  scheduler = new InMemoryMeetingScheduler(),
  tom = 'known'
}: Seed = {}): { scheduler: InMemoryMeetingScheduler } {
  const message: Message = aMessage({
    id: '$m',
    senderId: isOwn ? READER : '@bob:twake.test',
    senderName: isOwn ? 'Alice Martin' : 'Bob',
    isOwn,
    text: '📅 Sprint review',
    calendarEvent: { ...MEETING, ...meeting }
  })
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM })],
    messages: { [ROOM]: [message] }
  })
  const directory =
    tom === 'known'
      ? new InMemoryDirectory({ contacts: [reader] })
      : tom === 'none'
        ? undefined
        : silentDirectory(tom)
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
    {
      ...(directory ? { directory } : {}),
      ...(scheduler ? { meetingScheduler: scheduler } : {})
    }
  )
  // The tests that give none never read it
  return { scheduler: scheduler ?? new InMemoryMeetingScheduler() }
}

/** The message, once its card shows. */
async function shownMessage(): Promise<HTMLElement> {
  await screen.findByTestId('meeting-card')
  return screen.getByTestId('message')
}

/** Lets ToM answer, if it does. */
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

/** Calendar closes the event, the reader's answer then this one. */
async function calendarCloses(
  scheduler: InMemoryMeetingScheduler,
  partstat: MeetingPartstat | null
): Promise<void> {
  await act(async () => {
    scheduler.answer(partstat)
    await Promise.resolve()
  })
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull()
  })
}

describe('answering a meeting of Twake Calendar from its card', () => {
  it('offers Yes and No to a reader the meeting invites', async () => {
    renderAnswer()

    const message = await shownMessage()
    expect(
      await within(message).findByRole('button', { name: YES })
    ).toBeTruthy()
    expect(within(message).getByRole('button', { name: NO })).toBeTruthy()
    // The event in Calendar stays
    expect(within(message).getByRole('link', { name: SEE })).toBeTruthy()
  })

  it('offers them in the language of the reader', async () => {
    renderAnswer({ lang: 'fr' })

    const message = await shownMessage()
    expect(
      await within(message).findByRole('button', { name: 'Oui' })
    ).toBeTruthy()
    expect(within(message).getByRole('button', { name: 'Non' })).toBeTruthy()
  })

  it('knows the reader by any of their addresses, whatever its case', async () => {
    renderAnswer({
      meeting: {
        attendees: [
          { email: 'bob@twake.test', name: 'Bob Martin' },
          { email: 'A.Martin@Twake.test', name: null }
        ]
      }
    })

    const message = await shownMessage()
    expect(
      await within(message).findByRole('button', { name: YES })
    ).toBeTruthy()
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
          { email: 'bob@twake.test', name: 'Bob Martin' },
          { email: 'carol@twake.test', name: null }
        ]
      }
    })

    const message = await shownMessage()
    await settle()
    expect(within(message).queryByRole('button', { name: YES })).toBeNull()
    expect(within(message).queryByRole('button', { name: NO })).toBeNull()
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

  it.each([
    ['without ToM', 'none'],
    ['while ToM has not said who the reader is', 'pending'],
    ['when ToM cannot say who the reader is', 'fails']
  ] as const)('offers no answer %s', async (_case, tom) => {
    renderAnswer({ tom })

    const message = await shownMessage()
    await settle()
    expect(within(message).queryByRole('button', { name: YES })).toBeNull()
    expect(within(message).getByRole('link', { name: SEE })).toBeTruthy()
  })

  it('opens the event in Calendar, in a dialog of Chat, with the answer Yes', async () => {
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
  })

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

  // The answer Calendar gives back when it closes, as given in this page
  it('marks the answer Calendar confirmed once it closes', async () => {
    const { scheduler } = renderAnswer()
    await answer(YES)
    await waitFor(() => {
      expect(scheduler.opened).toHaveLength(1)
    })

    await calendarCloses(scheduler, 'ACCEPTED')

    const message = screen.getByTestId('message')
    expect(
      within(message).getByRole('button', { name: YES, pressed: true })
    ).toBeTruthy()
    expect(
      within(message).queryByRole('button', { name: NO, pressed: true })
    ).toBeNull()
  })

  it('marks the answer changed in Calendar, not the one clicked', async () => {
    const { scheduler } = renderAnswer()
    await answer(YES)
    await waitFor(() => {
      expect(scheduler.opened).toHaveLength(1)
    })

    await calendarCloses(scheduler, 'DECLINED')

    const message = screen.getByTestId('message')
    expect(
      within(message).getByRole('button', { name: NO, pressed: true })
    ).toBeTruthy()
    expect(
      within(message).queryByRole('button', { name: YES, pressed: true })
    ).toBeNull()
  })

  it.each([
    ['closed without an answer', null],
    ['answered maybe', 'TENTATIVE']
  ] as const)(
    'marks neither when Calendar closes %s',
    async (_case, partstat) => {
      const { scheduler } = renderAnswer()
      await answer(NO)
      await waitFor(() => {
        expect(scheduler.opened).toHaveLength(1)
      })

      await calendarCloses(scheduler, partstat)

      const message = screen.getByTestId('message')
      expect(
        within(message).queryByRole('button', { name: YES, pressed: true })
      ).toBeNull()
      expect(
        within(message).queryByRole('button', { name: NO, pressed: true })
      ).toBeNull()
      // Still there, to answer again
      expect(within(message).getByRole('button', { name: YES })).toBeTruthy()
    }
  )

  it('closes the dialog by its close button while Calendar loads', async () => {
    const { scheduler } = renderAnswer()
    const dialog = await answer(YES)

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(scheduler.stopCount).toBeGreaterThan(0)
  })

  it('says so when Calendar cannot show the event, the link to it kept', async () => {
    const { scheduler } = renderAnswer()
    await answer(YES)
    await waitFor(() => {
      expect(scheduler.opened).toHaveLength(1)
    })

    await act(async () => {
      scheduler.fail('no service for OPEN')
      await Promise.resolve()
    })

    expect(await screen.findByText(UNAVAILABLE)).toBeTruthy()
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(
      within(screen.getByTestId('message')).getByRole('link', { name: SEE })
    ).toBeTruthy()
  })

  // As « Schedule a meeting » (Clément, 2026-11-11, « Se connecter comme
  // Drive »): the click signs in to the Twake SSO, then opens
  it('signs in to the Twake SSO first when the page is not signed in', async () => {
    const scheduler = new InMemoryMeetingScheduler({ isSignedIn: false })
    renderAnswer({ scheduler })

    await answer(YES)

    expect(scheduler.signInCount).toBe(1)
    await waitFor(() => {
      expect(scheduler.opened[0]).toMatchObject({ partstat: 'ACCEPTED' })
    })
  })

  it('says so when the sign-in is refused, and opens nothing', async () => {
    const scheduler = new InMemoryMeetingScheduler({
      isSignedIn: false,
      signIn: 'fails'
    })
    renderAnswer({ scheduler })
    const message = await shownMessage()

    fireEvent.click(await within(message).findByRole('button', { name: YES }))

    expect(await screen.findByText(UNAVAILABLE)).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(scheduler.opened).toHaveLength(0)
  })
})
