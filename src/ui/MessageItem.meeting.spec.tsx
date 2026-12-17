/** @jest-environment jsdom */
// Clément, 2026-11-20: a meeting created by « Schedule a meeting » (D672)
// showed as its raw text and an empty preview « Twake Calendar ». A message
// that carries a meeting of Calendar (D769) is drawn as its card: a date
// tile, the title, when it is in the language and the zone of the reader,
// « Join », its copy, and « See in your Calendar ». Its
// links come from any member, with any client: a label that vouches for a
// link is given only to a link of the services of the deployment.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { type SupportedLanguage } from '@/app/languages'
import { openCallInTwakeSpace } from '@/app/twakeSpace'
import { type Contact } from '@/domain/contact'
import { type Message } from '@/domain/message'
import { type RoomMemberDetail } from '@/domain/roomManagement'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'
import { withToasts } from '@/test/withToasts'

import { MessageItem } from './MessageItem'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
// Twake Space is the other side of a frame: whether it takes a call is
// played here
jest.mock('@/app/twakeSpace', () => ({
  ...jest.requireActual<Record<string, unknown>>('@/app/twakeSpace'),
  openCallInTwakeSpace: jest.fn()
}))

const ROOM = '!r'
const MEET = 'https://meet.twake.test'
const CALENDAR = 'https://twake.test/calendar'
const VIDEO = 'https://meet.twake.test/abc-defg-hij'
const EVENT = 'https://twake.test/calendar/events/uid-1'

const JOIN = 'Join'
const SEE = 'See in your Calendar'
const COPY = 'Copy link'

/** The text other clients read, as « Schedule a meeting » writes it. */
const BODY = [
  '📅 Sprint review',
  'Thursday, November 12, 2026, 10:00 – 11:00 AM GMT+1',
  VIDEO,
  EVENT
].join('\n')

/** The meeting a message carries: its attendees by their Matrix id. */
type AnnouncedMeeting = NonNullable<Message['calendarEvent']>

const BOB = '@bob:twake.test'

const MEETING: AnnouncedMeeting = {
  uid: 'uid-1',
  title: 'Sprint review',
  start: '2026-11-12T09:00:00Z',
  end: '2026-11-12T10:00:00Z',
  allDay: false,
  timeZone: 'Europe/Paris',
  videoConferenceUrl: VIDEO,
  url: EVENT,
  // Every attendee, the organizer too (meeting card v2, 2026-11-20): Bob by
  // his Matrix id, Carol, whom the address book did not know, by her name
  attendees: [
    { userId: BOB, name: 'Bob Martin' },
    { userId: null, name: 'Carol Dupont' }
  ]
}

/** Bob as the app knows him: in the room and in ToM, the same. */
const BOB_PICTURE = 'mxc://twake.test/bob'
const bobAs = (
  avatarUrl: string | null
): { member: RoomMemberDetail; contact: Contact } => ({
  member: {
    userId: BOB,
    name: 'Robert Martin',
    avatarUrl,
    powerLevel: 0,
    role: 'member',
    isInvited: false,
    isBot: false,
    isReadOnly: false,
    isCreator: false,
    isOwner: false
  },
  contact: {
    userId: BOB,
    displayName: 'Robert Martin',
    firstName: null,
    lastName: null,
    emails: [],
    phones: [],
    avatarUrl
  }
})

interface Seed {
  meeting?: Partial<AnnouncedMeeting> | null
  /**
   * Bob as the app knows him, his picture or none (room and ToM alike);
   * absent: nobody knows him, no ToM.
   */
  bob?: { avatarUrl: string | null }
  lang?: SupportedLanguage
  meetUrl?: string | null
  calendarUrl?: string | null
}

/** A meeting announced by Bob, the homeserver able to preview its links. */
function renderMeeting({
  meeting = {},
  lang = 'en',
  meetUrl = MEET,
  calendarUrl = CALENDAR,
  bob
}: Seed = {}): InMemoryChatRepository {
  const message: Message = aMessage({
    id: '$m',
    senderName: 'Bob',
    text: BODY,
    ...(meeting ? { calendarEvent: { ...MEETING, ...meeting } } : {})
  })
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM })],
    messages: { [ROOM]: [message] }
  })
  // What Calendar says of its pages: a preview, had the link been text
  for (const href of [VIDEO, EVENT])
    repository.linkPreviews.set(href, {
      title: 'Twake Calendar',
      description: null,
      siteName: null,
      imageMxc: null,
      imageWidth: null,
      imageHeight: null
    })
  const roomManagement = new InMemoryRoomManagement()
  const known = bob ? bobAs(bob.avatarUrl) : null
  if (known) roomManagement.members.set(ROOM, [known.member])
  if (bob?.avatarUrl)
    repository.media.set(bob.avatarUrl, {
      data: new Uint8Array([137, 80, 78, 71]),
      mimeType: 'image/png'
    })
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
    roomManagement,
    { meetUrl, twakeCalendarUrl: calendarUrl },
    known
      ? { directory: new InMemoryDirectory({ contacts: [known.contact] }) }
      : {}
  )
  return repository
}

const card = (): Promise<HTMLElement> => screen.findByTestId('meeting-card')

/** Lets the preview of a link, if one was asked for, come. */
const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 50))
  })

describe('a meeting of Twake Calendar in the conversation', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('keeps the text and the preview of a message without a meeting', async () => {
    renderMeeting({ meeting: null })

    // The preview the card replaces: the homeserver gives one here
    expect(await screen.findByTestId('link-preview')).toBeTruthy()
    expect(screen.getByText(/📅 Sprint review/)).toBeTruthy()
    expect(screen.queryByTestId('meeting-card')).toBeNull()
  })

  /*
   * Clément, 2026-12-15, with the Figma frame of the card: the card is not
   * inside a bubble. It is drawn as a jumbo emoji is: the bubble transparent,
   * no shadow, no tail; the card keeps its own surface, and the time (and
   * the status) stay under it, on the right. Reverses « the bubble is its
   * surface » of D769.
   */
  describe('flat, not in a bubble', () => {
    const NO_FILL = ['', 'transparent', 'rgba(0, 0, 0, 0)']

    it('has a transparent bubble with no shadow and no tail', async () => {
      renderMeeting()
      await card()

      const bubble = screen.getByTestId('message-bubble')
      const style = getComputedStyle(bubble)
      expect(NO_FILL).toContain(style.backgroundColor)
      expect(['', 'none']).toContain(style.boxShadow)
      expect(screen.queryByTestId('bubble-tail')).toBeNull()
    })

    it('keeps the bubble of a message that carries no meeting', async () => {
      renderMeeting({ meeting: null })
      await screen.findByTestId('link-preview')

      const style = getComputedStyle(screen.getByTestId('message-bubble'))
      expect(NO_FILL).not.toContain(style.backgroundColor)
      expect(screen.getByTestId('bubble-tail')).toBeTruthy()
    })

    it('keeps the surface of the card itself', async () => {
      renderMeeting()

      const style = getComputedStyle(await card())
      expect(NO_FILL).not.toContain(style.backgroundColor)
    })

    it('shows the time under the card, on the right', async () => {
      renderMeeting()
      const shown = await card()

      const article = screen.getByRole('article')
      const time = (article.getAttribute('aria-label') ?? '').split(', ').at(-1)
      const stamp = within(article)
        .getAllByText(time ?? '')
        .find(element => !shown.contains(element))
      if (!stamp) throw new Error('the time is not shown under the card')
      expect(
        shown.compareDocumentPosition(stamp) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
      let pushedRight = false
      for (
        let node: HTMLElement | null = stamp;
        node && node !== article;
        node = node.parentElement
      )
        if (getComputedStyle(node).marginLeft === 'auto') pushedRight = true
      expect(pushedRight).toBe(true)
    })
  })

  it('draws the card in place of the text, with no link preview', async () => {
    renderMeeting()

    expect((await card()).textContent).toContain('Sprint review')
    await settle()
    expect(screen.queryByTestId('link-preview')).toBeNull()
    // Neither the fallback text nor its raw links
    expect(screen.queryByText(/📅/)).toBeNull()
    expect(screen.queryByText(/GMT\+1/)).toBeNull()
    expect(screen.queryByText(VIDEO)).toBeNull()
    expect(screen.queryByText(EVENT)).toBeNull()
  })

  it('shows the month and the day of the meeting on its tile', async () => {
    renderMeeting()

    // Its own words, apart from the line that says when it is
    const tile = await card()
    expect(within(tile).getByText('Nov')).toBeTruthy()
    expect(within(tile).getByText('12')).toBeTruthy()
  })

  // Design « B modified » (Clément, 2026-11-20): under the title, ONE short
  // line « day · hours » in the zone of the reader, no year, then that zone
  // on its own line. Intl spaces its ranges with U+2009 and puts U+202F
  // before « AM »: the patterns take any space
  it('says when it is on one short line, the zone of the reader on its own', async () => {
    // Jest reads in UTC: 09:00Z, set in Paris, is 9:00 here, not 10:00
    renderMeeting()

    const shown = await card()
    const when = within(shown).getByText(
      /^Thursday, Nov 12 · 0?9:00\s–\s10:00(\sAM)?$/
    )
    const zone = within(shown).getByText(/^(?:UTC|GMT)(?:\+0)?$/)
    expect(when).not.toBe(zone)
    expect(when.textContent).not.toMatch(/2026|UTC|GMT|\b11:00\b/)
  })

  it('draws the tile, then the title, then the day and hours, then the zone', async () => {
    renderMeeting()

    const shown = await card()
    const inOrder = [
      within(shown).getByText('12'),
      within(shown).getByText('Sprint review'),
      within(shown).getByText(/^Thursday, Nov 12 ·/),
      within(shown).getByText(/^(?:UTC|GMT)(?:\+0)?$/)
    ]
    inOrder.slice(1).forEach((next, index) => {
      const before = inOrder[index]
      expect(
        before &&
          before.compareDocumentPosition(next) &
            Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
    })
  })

  it('says when it is in the language of the reader', async () => {
    renderMeeting({ lang: 'fr' })

    // « Samedi 21 nov. · 10:00 – 11:00 » of the mockup: capital, short month
    expect(
      within(await card()).getByText(/^Jeudi 12 nov\. · 0?9:00\s–\s10:00$/)
    ).toBeTruthy()
  })

  it('gives the days of an all-day meeting, never hours nor a zone, its end excluded', async () => {
    renderMeeting({
      meeting: {
        start: '2026-11-09T00:00:00.000Z',
        end: '2026-11-10T00:00:00.000Z',
        allDay: true
      }
    })

    const shown = await card()
    expect(within(shown).getByText('9')).toBeTruthy()
    expect(within(shown).getByText('Monday, Nov 9')).toBeTruthy()
    expect(shown.textContent).not.toMatch(/\b10\b|\d:\d\d|UTC|GMT|2026/)
  })

  it('offers to join the video conference and to see the event in Calendar', async () => {
    renderMeeting()
    await card()

    expect(screen.getByRole('link', { name: JOIN }).getAttribute('href')).toBe(
      VIDEO
    )
    // The orange join: only a link of Meet gets it (decision 2026-11-20)
    expect(screen.getByTestId('meeting-join').getAttribute('href')).toBe(VIDEO)
    expect(screen.getByRole('button', { name: COPY })).toBeTruthy()
    expect(screen.getByRole('link', { name: SEE }).getAttribute('href')).toBe(
      EVENT
    )
  })

  // A button label holds on one line of a card 320 px wide, in one or two
  // words (design feedback 2026-10-27): « Join », never « Join the video
  // conference », which wrapped
  it('names the join in one word, in the language of the reader', async () => {
    renderMeeting({ lang: 'fr' })
    await card()

    expect(
      screen.getByRole('link', { name: 'Rejoindre' }).getAttribute('href')
    ).toBe(VIDEO)
  })

  it('offers neither join nor copy without a video conference, nor Calendar without a link', async () => {
    renderMeeting({ meeting: { videoConferenceUrl: null, url: null } })
    await card()

    expect(screen.queryByRole('link', { name: JOIN })).toBeNull()
    expect(screen.queryByRole('button', { name: COPY })).toBeNull()
    expect(screen.queryByRole('link', { name: SEE })).toBeNull()
  })

  it('copies the link of the video conference', async () => {
    const writeText = jest.fn(() => Promise.resolve())
    Object.assign(navigator, { clipboard: { writeText } })
    renderMeeting()
    await card()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: COPY }))
      await Promise.resolve()
    })

    expect(writeText).toHaveBeenCalledWith(VIDEO)
  })

  it('says so when the browser refuses the copy', async () => {
    const writeText = jest.fn(() => Promise.reject(new Error('denied')))
    Object.assign(navigator, { clipboard: { writeText } })
    renderMeeting()
    await card()

    fireEvent.click(screen.getByRole('button', { name: COPY }))

    expect(
      await screen.findByText('Your browser blocked copying.')
    ).toBeTruthy()
  })

  it('joins inside Twake Space as a link to Meet in a message does', async () => {
    jest.mocked(openCallInTwakeSpace).mockReturnValue(true)
    renderMeeting()
    await card()

    const isFollowed = fireEvent.click(screen.getByRole('link', { name: JOIN }))

    expect(openCallInTwakeSpace).toHaveBeenCalledWith(VIDEO, MEET)
    // Twake Space opens its call window: no tab
    expect(isFollowed).toBe(false)
  })

  it('opens the video conference in a tab off Twake Space', async () => {
    jest.mocked(openCallInTwakeSpace).mockReturnValue(false)
    renderMeeting()
    await card()

    const join = screen.getByRole('link', { name: JOIN })

    expect(join.getAttribute('target')).toBe('_blank')
    expect(fireEvent.click(join)).toBe(true)
  })

  // Meeting card v2 (Clément, 2026-11-20, after the preview of Calendar):
  // who is invited, never their replies (a snapshot of the creation)
  it('shows who is invited: their avatars and how many they are', async () => {
    renderMeeting()

    const shown = await card()
    expect(within(shown).getByText('2 participants')).toBeTruthy()
    // Nobody knows Bob here: the initials of the name of the meeting
    expect(within(shown).getByText('BM')).toBeTruthy()
    expect(within(shown).getByText('CD')).toBeTruthy()
  })

  // Orchestrator, 2026-11-20: a person with a Matrix id is drawn as the app
  // draws people, not by the name any member wrote in the key
  it('draws an attendee with a Matrix id as the app knows that person', async () => {
    renderMeeting({ bob: { avatarUrl: null } })

    const shown = await card()
    expect(await within(shown).findByText('RM')).toBeTruthy()
    expect(within(shown).queryByText('BM')).toBeNull()
    // Carol, without an id, keeps the name of the meeting
    expect(within(shown).getByText('CD')).toBeTruthy()
  })

  it('draws the picture of an attendee the app knows', async () => {
    stubMediaBrowser()
    renderMeeting({ bob: { avatarUrl: BOB_PICTURE } })

    const shown = await card()
    await waitFor(() => {
      expect(shown.querySelector('img[src="blob:image/png"]')).not.toBeNull()
    })
  })

  it('counts an attendee with neither an id nor a name, drawn without a name', async () => {
    renderMeeting({
      meeting: {
        attendees: [
          { userId: BOB, name: 'Bob Martin' },
          { userId: null, name: 'Carol Dupont' },
          { userId: null, name: null }
        ]
      }
    })

    const shown = await card()
    expect(within(shown).getByText('3 participants')).toBeTruthy()
    expect(shown.textContent).not.toMatch(/null|undefined/)
  })

  it('counts one attendee in the singular', async () => {
    renderMeeting({
      meeting: { attendees: [{ userId: BOB, name: 'Bob Martin' }] }
    })

    expect(within(await card()).getByText('1 participant')).toBeTruthy()
  })

  it('names nobody for a meeting that lists no attendee (sent before v2)', async () => {
    renderMeeting({ meeting: { attendees: [] } })

    const shown = await card()
    expect(shown.textContent).toContain('Sprint review')
    expect(shown.textContent).not.toMatch(/participant/i)
  })

  // A label that vouches for a link is given by origin alone, never by a
  // look of the address
  describe('a link that is not of the services of the deployment', () => {
    it.each([
      ['another site', 'https://evil.test/abc-defg-hij', 'evil.test'],
      [
        'a site named after Meet',
        'https://meet.twake.test.evil.test/abc',
        'meet.twake.test.evil.test'
      ],
      [
        'a site behind the name of Meet',
        'https://meet.twake.test@evil.test/abc',
        'evil.test'
      ],
      [
        'Meet without its https',
        'http://meet.twake.test/abc',
        'meet.twake.test'
      ]
    ])(
      'shows its host as a plain link in place of « Join »: %s',
      async (_case, videoConferenceUrl, host) => {
        renderMeeting({ meeting: { videoConferenceUrl } })
        await card()

        expect(screen.queryByRole('link', { name: JOIN })).toBeNull()
        expect(
          screen.getByRole('link', { name: host }).getAttribute('href')
        ).toBe(videoConferenceUrl)
        // Decision 2026-11-20: never the orange join, whose long host
        // wrapped it to 122 px; its copy stays
        expect(screen.queryByTestId('meeting-join')).toBeNull()
        expect(screen.getByRole('button', { name: COPY })).toBeTruthy()
      }
    )

    it.each([
      ['another site', 'https://evil.test/calendar/events/uid-1', 'evil.test'],
      [
        'a site named after Calendar',
        'https://twake.test.evil.test/calendar/events/uid-1',
        'twake.test.evil.test'
      ]
    ])(
      'shows its host in place of « See in your Calendar »: %s',
      async (_case, url, host) => {
        renderMeeting({ meeting: { url } })
        await card()

        expect(screen.queryByRole('link', { name: SEE })).toBeNull()
        expect(
          screen.getByRole('link', { name: host }).getAttribute('href')
        ).toBe(url)
      }
    )

    it('names Calendar for any page of its origin', async () => {
      const url = 'https://twake.test/other/uid-1'
      renderMeeting({ meeting: { url } })
      await card()

      expect(screen.getByRole('link', { name: SEE }).getAttribute('href')).toBe(
        url
      )
    })

    it('shows the hosts where the deployment has neither Meet nor Calendar', async () => {
      renderMeeting({ meetUrl: null, calendarUrl: null })
      await card()

      expect(screen.queryByRole('link', { name: JOIN })).toBeNull()
      expect(screen.queryByRole('link', { name: SEE })).toBeNull()
      expect(
        screen
          .getByRole('link', { name: 'meet.twake.test' })
          .getAttribute('href')
      ).toBe(VIDEO)
      expect(screen.queryByTestId('meeting-join')).toBeNull()
      expect(screen.getByRole('button', { name: COPY })).toBeTruthy()
      expect(
        screen.getByRole('link', { name: 'twake.test' }).getAttribute('href')
      ).toBe(EVENT)
    })
  })

  // A series picked in Twake Calendar (Clément, 2026-12-03): the card shows
  // the occurrence that is on or the next one, not the master of June
  describe('a series', () => {
    const DAILY = {
      start: '2026-06-01T09:00:00Z',
      end: '2026-06-01T10:00:00Z',
      recurrence: { rrule: 'FREQ=DAILY', exdates: [], overrides: [] }
    }

    /** Freezes the clock of `Date` at that instant; every timer still runs. */
    const clockAt = (iso: string): void => {
      jest.useFakeTimers({
        now: new Date(iso),
        doNotFake: [
          'hrtime',
          'nextTick',
          'performance',
          'queueMicrotask',
          'requestAnimationFrame',
          'cancelAnimationFrame',
          'requestIdleCallback',
          'cancelIdleCallback',
          'setImmediate',
          'clearImmediate',
          'setInterval',
          'clearInterval',
          'setTimeout',
          'clearTimeout'
        ]
      })
    }

    afterEach(() => {
      jest.useRealTimers()
    })

    it('shows the day and the hours of its next occurrence on its tile and its line', async () => {
      clockAt('2026-11-25T12:00:00Z')
      renderMeeting({ meeting: DAILY })

      const shown = await card()

      // Thursday 26 November: the master is 11:00 in Paris in June, so 10:00 – 11:00
      // in UTC in November (the local hour holds across the change of time)
      expect(within(shown).getByText('Nov')).toBeTruthy()
      expect(within(shown).getByText('26')).toBeTruthy()
      expect(
        within(shown).getByText(/^Thursday, Nov 26 · 10:00\s–\s11:00(\sAM)?$/)
      ).toBeTruthy()
      expect(shown.textContent).not.toMatch(/Jun/)
    })

    it('shows the occurrence that is on today', async () => {
      clockAt('2026-11-25T10:30:00Z')
      renderMeeting({ meeting: DAILY })

      const shown = await card()

      expect(within(shown).getByText('25')).toBeTruthy()
      expect(
        within(shown).getByText(/^Wednesday, Nov 25 · 10:00\s–\s11:00(\sAM)?$/)
      ).toBeTruthy()
    })
  })
})
