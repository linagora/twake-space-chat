/** @jest-environment jsdom */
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

const BODY = [
  '📅 Sprint review',
  'Thursday, November 12, 2026, 10:00 – 11:00 AM GMT+1',
  VIDEO,
  EVENT
].join('\n')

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
  attendees: [
    { userId: BOB, name: 'Bob Martin' },
    { userId: null, name: 'Carol Dupont' }
  ]
}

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
  bob?: { avatarUrl: string | null }
  lang?: SupportedLanguage
  meetUrl?: string | null
  calendarUrl?: string | null
}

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

    expect(await screen.findByTestId('link-preview')).toBeTruthy()
    expect(screen.getByText(/📅 Sprint review/)).toBeTruthy()
    expect(screen.queryByTestId('meeting-card')).toBeNull()
  })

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
    expect(screen.queryByText(/📅/)).toBeNull()
    expect(screen.queryByText(/GMT\+1/)).toBeNull()
    expect(screen.queryByText(VIDEO)).toBeNull()
    expect(screen.queryByText(EVENT)).toBeNull()
  })

  it('shows the month and the day of the meeting on its tile', async () => {
    renderMeeting()

    const tile = await card()
    expect(within(tile).getByText('Nov')).toBeTruthy()
    expect(within(tile).getByText('12')).toBeTruthy()
  })

  it('says when it is on one short line, the zone of the reader on its own', async () => {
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
    expect(screen.getByTestId('meeting-join').getAttribute('href')).toBe(VIDEO)
    expect(screen.getByRole('button', { name: COPY })).toBeTruthy()
    expect(screen.getByRole('link', { name: SEE }).getAttribute('href')).toBe(
      EVENT
    )
  })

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

  it('shows who is invited: their avatars and how many they are', async () => {
    renderMeeting()

    const shown = await card()
    expect(within(shown).getByText('2 participants')).toBeTruthy()
    expect(within(shown).getByText('BM')).toBeTruthy()
    expect(within(shown).getByText('CD')).toBeTruthy()
  })

  it('draws an attendee with a Matrix id as the app knows that person', async () => {
    renderMeeting({ bob: { avatarUrl: null } })

    const shown = await card()
    expect(await within(shown).findByText('RM')).toBeTruthy()
    expect(within(shown).queryByText('BM')).toBeNull()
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

  describe('a series', () => {
    const DAILY = {
      start: '2026-06-01T09:00:00Z',
      end: '2026-06-01T10:00:00Z',
      recurrence: { rrule: 'FREQ=DAILY', exdates: [], overrides: [] }
    }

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
