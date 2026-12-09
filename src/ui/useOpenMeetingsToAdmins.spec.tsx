/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'

import { TwakeMuiThemeProvider } from '@linagora/twake-mui'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { ACCESSIBLE_THEME } from '@/app/theme'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryMeetingScheduler } from '@/test/fakes/InMemoryMeetingScheduler'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'

import { RoomMeetings } from './RoomMeetings'
import { ChatAppProvider } from './chatAppContext'
import { useOpenMeetingsToAdmins } from './useOpenMeetingsToAdmins'

/*
 * Meetings: admins, and the members of a direct message, may associate
 * (fix/meeting-level-admins). On ng the server leaves the state of the
 * meetings to level 100: when a room opens, the app opens it to the admins
 * once, then the section « Meetings » reads its rights again, so that
 * « Associate a meeting » shows without a reload.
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
const FIRST = '!first:twake.test'
const SECOND = '!second:twake.test'
const CALENDAR = 'https://twake.test/calendar'
const ASSOCIATE = 'Associate a meeting'

/** What the pane of a room does: opens it to the admins, shows its meetings. */
function Opened({ roomId }: { roomId: string }): React.JSX.Element {
  useOpenMeetingsToAdmins(roomId)
  return <RoomMeetings roomId={roomId} onSeeAll={() => undefined} />
}

function setUp({ canChange = false } = {}): {
  opened: jest.SpyInstance
  open: (roomId: string) => void
} {
  stubMediaBrowser()
  const repository = new InMemoryChatRepository({
    rooms: [
      aRoom({ id: FIRST, name: 'First' }),
      aRoom({ id: SECOND, name: 'Second' })
    ]
  })
  repository.syncState = 'ready'
  repository.canChangeMeetings = canChange
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(ME),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    meetUrl: null,
    meetingScheduler: new InMemoryMeetingScheduler()
  })
  const opened = jest.spyOn(app.meetings, 'openMeetingsToAdmins')
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  })
  const tree = (roomId: string): React.JSX.Element => (
    <TwakeMuiThemeProvider themeOptions={ACCESSIBLE_THEME}>
      <I18nProvider lang="en">
        <QueryClientProvider client={client}>
          <ChatAppProvider
            value={{
              app,
              accountKey: ME,
              userId: ME,
              twakeCalendarUrl: CALENDAR
            }}
          >
            <Opened roomId={roomId} />
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    </TwakeMuiThemeProvider>
  )
  const view = render(tree(FIRST))
  return {
    opened,
    open: (roomId: string): void => {
      view.rerender(tree(roomId))
    }
  }
}

const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 50))
  })

describe('opening a room opens its meetings to the admins', () => {
  it('does it once for the room that opens', async () => {
    const { opened } = setUp()
    await settle()
    expect(opened).toHaveBeenCalledTimes(1)
    expect(opened).toHaveBeenCalledWith(FIRST)
  })

  it('does it again for the next room that opens, for that room', async () => {
    const { opened, open } = setUp()
    await settle()

    open(SECOND)
    await settle()

    expect(opened).toHaveBeenCalledTimes(2)
    expect(opened).toHaveBeenLastCalledWith(SECOND)
  })

  it('does not do it again when the same room is shown again', async () => {
    const { opened, open } = setUp()
    await settle()

    open(FIRST)
    await settle()

    expect(opened).toHaveBeenCalledTimes(1)
  })

  it('offers « Associate a meeting » once the room is opened to the admins, without a reload', async () => {
    setUp({ canChange: false })

    await waitFor(() => {
      expect(screen.getByTestId('room-meetings-associate')).toBeTruthy()
    })
    expect(
      screen
        .getByRole('button', { name: ASSOCIATE })
        .getAttribute('data-testid')
    ).toBe('room-meetings-associate')
  })
})
