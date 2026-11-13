/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { screen, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type Message } from '@/domain/message'
import { aMessage } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { PinnedView } from './PinnedView'
import { ChatAppProvider } from './chatAppContext'
import { formatTime } from './format'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined]
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

/** 15 January 2020, 14:30, far from today: the row shows a date, not « Today ». */
const SENT_AT = new Date(2020, 0, 15, 14, 30).getTime()

function renderPinnedView(pinned: readonly Message[] = []): void {
  const repository = new InMemoryChatRepository({ messages: { '!r': pinned } })
  repository.pinnedIds.set(
    '!r',
    pinned.map(message => message.id)
  )
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider
        value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
      >
        <PinnedView
          roomId="!r"
          onBack={() => undefined}
          onShown={() => undefined}
        />
      </ChatAppProvider>
    </QueryClientProvider>
  )
}

/** Reads like a bubble: author, then the message, then when it was sent. */
async function expectBubbleOrder(message: string): Promise<void> {
  const row = await screen.findByTestId('pinned-view-item')
  const time = formatTime(SENT_AT, 'en')
  const text = row.textContent
  expect(text.indexOf('Bob')).toBeGreaterThanOrEqual(0)
  expect(text.indexOf('Bob')).toBeLessThan(text.indexOf(message))
  expect(text.indexOf(message)).toBeLessThan(text.indexOf('15'))
  expect(text.indexOf(message)).toBeLessThan(text.indexOf(time))

  // The name stands alone, not on the line of the date
  const name = within(row).getByText('Bob')
  const body = within(row).getByText(message)
  const date = within(row).getByText(content => content.includes(time))
  expect(date.textContent).not.toContain('Bob')
  expect(
    name.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy()
  expect(
    body.compareDocumentPosition(date) & Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy()
}

describe('PinnedView', () => {
  it('has the bar of the side pane, with its back arrow and title', () => {
    renderPinnedView()

    const bar = within(screen.getByTestId('pane-header'))
    expect(bar.getByTestId('pinned-view-back')).toBeTruthy()
    expect(bar.getByRole('heading', { level: 1 }).textContent).toBe(
      'chat.pinnedAll'
    )
  })

  it('shows a pinned message as a bubble: name, text, then the date below', async () => {
    renderPinnedView([
      aMessage({
        id: '$one',
        senderName: 'Bob',
        text: 'Pinned text',
        sentAt: SENT_AT
      })
    ])

    await expectBubbleOrder('Pinned text')
  })

  it('shows a pinned file as a bubble: name, file name, then the date below', async () => {
    renderPinnedView([
      aMessage({
        id: '$file',
        senderName: 'Bob',
        text: 'caption',
        attachment: { name: 'photo.png' } as never,
        sentAt: SENT_AT
      })
    ])

    await expectBubbleOrder('photo.png')
  })
})
