/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from '@testing-library/react'

import { TwakeMuiThemeProvider } from '@linagora/twake-mui'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { ACCESSIBLE_THEME } from '@/app/theme'
import { type AnnouncedMeeting } from '@/domain/meeting'
import { type RoomInfo } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { hoverOn } from '@/test/engageMessage'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryMeetingScheduler } from '@/test/fakes/InMemoryMeetingScheduler'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'

import { ChatPane } from './ChatPane'
import { ChatAppProvider } from './chatAppContext'

/*
 * A meeting card already in the conversation (D769) is associated with the
 * room from the « … » of its message, « Associate with the room » (lot 3 of
 * « Meetings in Chat », Clément, 2026-11-20 and 2026-11-25), offered to a
 * member allowed to change the meetings of the room only. Nothing new goes
 * to the conversation then: the card is already there.
 */

// react-router ships as ES modules only
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/', search: '', state: null, key: 'k' }),
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useMatch: () => null,
  useParams: () => ({}),
  useNavigationType: () => 'POP',
  NavigationType: { Replace: 'REPLACE', Pop: 'POP', Push: 'PUSH' }
}))

const ME = '@me:twake.test'
const BOB = '@bob:twake.test'
const ROOM = '!room:twake.test'
const CALENDAR = 'https://twake.test/calendar'
const ASSOCIATE = 'Associate with the room'

const MEETING: AnnouncedMeeting = {
  uid: 'uid-1',
  title: 'Sprint review',
  start: '2099-01-05T10:00:00Z',
  end: '2099-01-05T11:00:00Z',
  allDay: false,
  timeZone: 'Europe/Paris',
  videoConferenceUrl: null,
  url: `${CALENDAR}/events/uid-1`,
  attendees: [{ userId: BOB, name: 'Bob' }]
}

const CARD_TEXT = '📅 Sprint review'
const PLAIN_TEXT = 'See you there'

const info: RoomInfo = {
  roomId: ROOM,
  name: 'General',
  avatarUrl: null,
  memberCount: 2,
  description: null,
  shareAlias: null,
  notificationLevel: 'all'
}

interface Pane {
  repository: InMemoryChatRepository
  analytics: InMemoryAnalytics
}

/** The conversation of a room where Bob announced a meeting, then spoke. */
function renderPane({ canChange = true }: { canChange?: boolean } = {}): Pane {
  stubMediaBrowser()
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, name: 'General' })],
    infos: [info],
    messages: {
      [ROOM]: [
        aMessage({
          id: '$card',
          senderId: BOB,
          senderName: 'Bob',
          text: CARD_TEXT,
          calendarEvent: MEETING,
          sentAt: 1
        }),
        aMessage({
          id: '$plain',
          senderId: BOB,
          senderName: 'Bob',
          text: PLAIN_TEXT,
          sentAt: 2
        })
      ]
    }
  })
  repository.syncState = 'ready'
  repository.canChangeMeetings = canChange
  // Who may not change the meetings has no right on the levels either (D905)
  repository.mayChangePowerLevels = canChange
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(ME),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics,
    meetingScheduler: new InMemoryMeetingScheduler()
  })
  render(
    <TwakeMuiThemeProvider themeOptions={ACCESSIBLE_THEME}>
      <I18nProvider lang="en">
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <ChatAppProvider
            value={{
              app,
              accountKey: ME,
              userId: ME,
              twakeCalendarUrl: CALENDAR
            }}
          >
            <ChatPane
              roomId={ROOM}
              isInfoOpen={false}
              onToggleInfo={() => undefined}
              onSearch={() => undefined}
              onOpenThread={() => undefined}
              onOpenProfile={() => undefined}
              focusEventId={null}
              isListFolded={false}
              onToggleList={() => undefined}
              isEmbedded={false}
            />
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    </TwakeMuiThemeProvider>
  )
  return { repository, analytics }
}

/** The menu of the « … » of the message showing `text`, open. */
async function openMenuOf(text: string): Promise<HTMLElement> {
  await screen.findByText(PLAIN_TEXT)
  const message = (await screen.findAllByTestId('message')).find(candidate =>
    candidate.textContent.includes(text)
  )
  if (!message) throw new Error(`No message « ${text} »`)
  // The toolbar is mounted for the message the pointer is on
  hoverOn(message)
  fireEvent.click(within(message).getByTestId('message-more'))
  return screen.findByRole('menu')
}

/** Lets what comes late (the rights of the room) come. */
const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 50))
  })

describe('« Associate with the room » on a meeting card', () => {
  it('associates the meeting of the card with the room, and sends nothing new', async () => {
    const { repository, analytics } = renderPane()
    await screen.findByTestId('meeting-card')
    await settle()
    const menu = await openMenuOf(MEETING.title)

    fireEvent.click(
      await within(menu).findByRole('menuitem', { name: ASSOCIATE })
    )

    await waitFor(async () => {
      expect(
        (await repository.fetchRoomMeetings(ROOM)).meetings.map(
          entry => entry.meeting?.title
        )
      ).toEqual([MEETING.title])
    })
    expect(repository.sentMessages).toEqual([])
    expect(
      analytics.events.filter(event => event.name === 'meeting_associated')
    ).toEqual([expect.objectContaining({ roomId: ROOM })])
  })

  it('is not offered to a member who may not change the meetings of the room', async () => {
    renderPane({ canChange: false })
    await screen.findByTestId('meeting-card')
    await settle()

    const menu = await openMenuOf(MEETING.title)

    expect(within(menu).queryByRole('menuitem', { name: ASSOCIATE })).toBeNull()
  })

  it('is not offered on a message that announces no meeting', async () => {
    renderPane()
    await settle()

    const menu = await openMenuOf(PLAIN_TEXT)

    expect(within(menu).queryByRole('menuitem', { name: ASSOCIATE })).toBeNull()
  })
})
