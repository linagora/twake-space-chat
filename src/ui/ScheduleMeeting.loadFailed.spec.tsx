/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { type ReactElement } from 'react'

import { TwakeMuiThemeProvider } from '@linagora/twake-mui'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { ACCESSIBLE_THEME } from '@/app/theme'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryMeetingScheduler } from '@/test/fakes/InMemoryMeetingScheduler'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { ChatAppProvider } from './chatAppContext'
import { useScheduleMeeting } from './useScheduleMeeting'

jest.mock('./MeetingDialog', () => {
  throw new Error('Loading chunk failed')
})

const ROOM = '!room:twake.test'
const CALENDAR = 'https://twake.test/calendar'

function Host(): ReactElement {
  const meeting = useScheduleMeeting(ROOM, () => undefined)
  return (
    <>
      <button
        type="button"
        onClick={event => meeting.action?.onClick(event.nativeEvent)}
      >
        {meeting.action?.label}
      </button>
      {meeting.dialog}
    </>
  )
}

function renderHost(): InMemoryAnalytics {
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({ rooms: [] })),
    roomManagement: new InMemoryRoomManagement('@me:twake.test'),
    directory: new InMemoryDirectory({}),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics,
    meetingScheduler: new InMemoryMeetingScheduler()
  })
  render(
    <TwakeMuiThemeProvider themeOptions={ACCESSIBLE_THEME}>
      <I18nProvider lang="en">
        <QueryClientProvider client={new QueryClient()}>
          <ChatAppProvider
            value={{
              app,
              accountKey: '@me:twake.test',
              userId: '@me:twake.test',
              twakeCalendarUrl: CALENDAR
            }}
          >
            <Host />
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    </TwakeMuiThemeProvider>
  )
  return analytics
}

beforeEach(() => {
  globalThis.reportError = jest.fn()
})

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'reportError')
  jest.restoreAllMocks()
})

async function chooseThenClose(): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: 'Schedule a meeting' }), {
    detail: 1
  })
  await screen.findByText('This part of the app could not load.')
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  await waitFor(() => {
    expect(
      screen.queryByText('This part of the app could not load.')
    ).toBeNull()
  })
}

const closings = (analytics: InMemoryAnalytics): unknown[] =>
  analytics.events.filter(event => event.name === 'meeting_form_closed')

it('tracks the form as cancelled when the user closes the notice', async () => {
  jest.spyOn(window, 'open').mockImplementation(() => null)
  const analytics = renderHost()

  await chooseThenClose()

  expect(closings(analytics)).toEqual([
    {
      name: 'meeting_form_closed',
      outcome: 'cancelled',
      attendeeCount: 0,
      missingCount: 0
    }
  ])
})

it('opens no tab of Calendar when the user closes the notice', async () => {
  const open = jest.spyOn(window, 'open').mockImplementation(() => null)
  renderHost()

  await chooseThenClose()

  expect(open).not.toHaveBeenCalled()
  expect(screen.queryByRole('link')).toBeNull()
})
