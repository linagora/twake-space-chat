/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

import {
  Button,
  SpaceOverlayProvider,
  TwakeMuiThemeProvider
} from '@linagora/twake-mui'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { ACCESSIBLE_THEME } from '@/app/theme'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { PageViews } from './AnalyticsConsentBar'
import { ChatAppProvider } from './chatAppContext'

/*
 * Need of 2026-11-25 (Clément, docs/analytics-plan.md « What confuses
 * people? »): a control clicked again and again is told as
 * `ui_rage_clicked`, once the burst is over (1 s), without waiting for
 * another click.
 */

jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/rooms/!a:hs', search: '', key: 'k' })
}))

function renderTracked(): { named: (name: string) => unknown[] } {
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics
  })
  render(
    <TwakeMuiThemeProvider themeOptions={ACCESSIBLE_THEME}>
      <SpaceOverlayProvider overlay={null}>
        <QueryClientProvider client={new QueryClient()}>
          <ChatAppProvider
            value={{ app, accountKey: '@a:hs', userId: '@a:hs' }}
          >
            <PageViews />
            <Button data-testid="send-message">Send</Button>
          </ChatAppProvider>
        </QueryClientProvider>
      </SpaceOverlayProvider>
    </TwakeMuiThemeProvider>
  )
  return {
    named: name => analytics.events.filter(event => event.name === name)
  }
}

beforeEach(() => {
  jest.useFakeTimers()
})

afterEach(() => {
  cleanup()
  jest.useRealTimers()
})

function clickSend(times: number): void {
  const send = screen.getByRole('button', { name: 'Send' })
  for (let i = 0; i < times; i += 1) {
    fireEvent.click(send, { detail: 1 })
    act(() => {
      jest.advanceTimersByTime(100)
    })
  }
}

describe('rage clicks on the page', () => {
  it('tells three quick clicks on one control a second after the first', () => {
    const { named } = renderTracked()

    clickSend(3)
    expect(named('ui_rage_clicked')).toEqual([])
    act(() => {
      jest.advanceTimersByTime(1000)
    })

    expect(named('ui_rage_clicked')).toEqual([
      {
        name: 'ui_rage_clicked',
        target: 'send-message',
        view: '/rooms/:roomId',
        count: 3
      }
    ])
  })

  it('tells nothing of two clicks', () => {
    const { named } = renderTracked()

    clickSend(2)
    act(() => {
      jest.advanceTimersByTime(2000)
    })

    expect(named('ui_rage_clicked')).toEqual([])
  })
})
