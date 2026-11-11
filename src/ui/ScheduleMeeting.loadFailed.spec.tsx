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

/*
 * « Schedule a meeting » (Dxxx) when the code of its dialog does not load (a
 * tab older than the deployment): the notice of the failed panel, and the end
 * of the form tracked as cancelled, nobody invited (mutator on #1050,
 * 2026-11-07). Its own file: the chunk fails for the whole file.
 */

jest.mock('./MeetingDialog', () => {
  throw new Error('Loading chunk failed')
})

const ROOM = '!room:twake.test'
const CALENDAR = 'https://twake.test/calendar'

/** The « + » item of the composer, as the composer draws it. */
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
    // The stack of the workplace: the form shows in a dialog of Chat, whose
    // code is what fails to load (without it, a tab opens at once)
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

/** « Schedule a meeting » chosen, its notice of failure closed. */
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

it('says the form invited nobody when its dialog does not load', async () => {
  jest.spyOn(window, 'open').mockImplementation(() => null)
  const analytics = renderHost()

  await chooseThenClose()

  expect(closings(analytics)).toEqual([
    expect.objectContaining({ attendeeCount: 0, missingCount: 0 })
  ])
})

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

  // The user gave up: nothing goes on in a tab, no link offered either
  expect(open).not.toHaveBeenCalled()
  expect(screen.queryByRole('link')).toBeNull()
})
