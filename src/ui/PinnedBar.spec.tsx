/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type Message } from '@/domain/message'
import { aMessage } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { PinnedBar } from './PinnedBar'
import { ChatAppProvider } from './chatAppContext'

const SENT_AT = Date.now() - 2 * 3_600_000

const mockSetSearchParams = jest.fn()
jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), mockSetSearchParams]
}))

function renderPinnedBar(
  pinned: readonly Message[],
  {
    lang = 'en',
    withShowAll = true
  }: { lang?: 'en' | 'fr'; withShowAll?: boolean } = {}
): { analytics: InMemoryAnalytics; onShowAll: jest.Mock } {
  const repository = new InMemoryChatRepository({ messages: { '!r': pinned } })
  repository.pinnedIds.set('!r', pinned.map(message => message.id).toReversed())
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics
  })
  const onShowAll = jest.fn()
  renderWithTheme(
    <I18nProvider lang={lang}>
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider
          value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
        >
          <PinnedBar roomId="!r" {...(withShowAll ? { onShowAll } : {})} />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  return { analytics, onShowAll }
}

const pin = (word: string): Message =>
  aMessage({
    id: `$${word}`,
    senderName: 'Bob',
    text: `Pin ${word}`,
    sentAt: SENT_AT
  })
const ONE = pin('one')
const TWO = [ONE, pin('two')]
const THREE = [...TWO, pin('three')]
const FIVE = [...THREE, pin('four'), pin('five')]

const banner = (): Promise<HTMLElement> => screen.findByTestId('pinned-banner')

const segments = (): HTMLElement[] =>
  within(screen.getByTestId('pinned-banner')).queryAllByTestId('pinned-segment')

const activeSegments = (): HTMLElement[] =>
  segments().filter(segment => segment.getAttribute('aria-current') === 'true')

afterEach(() => {
  mockSetSearchParams.mockReset()
})

describe('PinnedBar', () => {
  it('shows nothing when no message is pinned', async () => {
    renderPinnedBar([])

    await waitFor(() => {
      expect(screen.queryByTestId('pinned-banner')).toBeNull()
    })
  })

  describe('banner', () => {
    it('shows the last pinned message', async () => {
      renderPinnedBar(FIVE)

      expect((await banner()).textContent).toContain('Pin one')
    })

    it('titles one pin « Pinned message » alone, with no counter', async () => {
      renderPinnedBar([ONE])

      const bar = within(await banner())
      expect(bar.getByText('Pinned message', { exact: true })).toBeTruthy()
      expect(bar.queryByText(/\d+\/\d+/)).toBeNull()
    })

    it('titles several pins « Pinned message » followed by a separate counter « 1/5 »', async () => {
      renderPinnedBar(FIVE)

      const bar = within(await banner())
      expect(bar.getByText('Pinned message', { exact: true })).toBeTruthy()
      expect(bar.getByText('1/5', { exact: true })).toBeTruthy()
      expect(bar.queryByText(/ of /)).toBeNull()
    })

    it('says « Message épinglé » and « 1/5 » in French', async () => {
      renderPinnedBar(FIVE, { lang: 'fr' })

      const bar = within(await banner())
      expect(bar.getByText('Message épinglé', { exact: true })).toBeTruthy()
      expect(bar.getByText('1/5', { exact: true })).toBeTruthy()
    })

    it('reads its counter « 1 of 5 » to a screen reader, never « 1/5 », while the eye still sees « 1/5 »', async () => {
      renderPinnedBar(FIVE)

      const bar = await banner()
      expect(screen.getByRole('button', { name: /(^|[^\d-])1 of 5\b/ })).toBe(
        bar
      )
      expect(screen.queryByRole('button', { name: /1\/5/ })).toBeNull()
      expect(within(bar).getByText('1/5', { exact: true })).toBeTruthy()
    })

    it('reads its counter « 1 sur 5 » in French', async () => {
      renderPinnedBar(FIVE, { lang: 'fr' })

      const bar = await banner()
      expect(screen.getByRole('button', { name: /\b1 sur 5\b/ })).toBe(bar)
      expect(screen.queryByRole('button', { name: /1\/5/ })).toBeNull()
    })

    it('has one segment per pinned message on its left, the first one active', async () => {
      renderPinnedBar(THREE)

      await banner()
      expect(segments()).toHaveLength(3)
      expect(activeSegments()).toEqual([segments()[0]])
    })

    it('has one segment, active, for one pin', async () => {
      renderPinnedBar([ONE])

      await banner()
      expect(segments()).toHaveLength(1)
      expect(activeSegments()).toHaveLength(1)
    })

    it('shows 4 segments at most, as Telegram, one of them active', async () => {
      renderPinnedBar(FIVE)

      await banner()
      expect(segments()).toHaveLength(4)
      expect(activeSegments()).toEqual([segments()[0]])
    })

    it('has the list icon on its right, « All pinned messages », beside the banner, not inside it', async () => {
      renderPinnedBar(FIVE)

      const bar = await banner()
      const list = screen.getByRole('button', { name: 'All pinned messages' })
      expect(list).not.toBe(bar)
      expect(bar.contains(list)).toBe(false)
      expect(
        bar.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
    })

    it('has the list icon with one pin too', async () => {
      renderPinnedBar([ONE])

      await banner()
      expect(
        screen.getByRole('button', { name: 'All pinned messages' })
      ).toBeTruthy()
    })

    it('names the list icon « Tous les messages épinglés » in French', async () => {
      renderPinnedBar(FIVE, { lang: 'fr' })

      await banner()
      expect(
        screen.getByRole('button', { name: 'Tous les messages épinglés' })
      ).toBeTruthy()
    })

    it('draws the list icon as an icon, its name in no written label', async () => {
      renderPinnedBar(FIVE)

      await banner()
      const list = screen.getByRole('button', { name: 'All pinned messages' })
      expect(list.textContent).not.toContain('All pinned messages')
    })
  })

  describe('opening the pane of the pins', () => {
    it('the list icon opens the pane', async () => {
      const { onShowAll } = renderPinnedBar(FIVE)

      await banner()
      fireEvent.click(
        screen.getByRole('button', { name: 'All pinned messages' })
      )

      expect(onShowAll).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('menu')).toBeNull()
    })

    it('a click on the banner opens the pane, with several pins', async () => {
      const { onShowAll } = renderPinnedBar(FIVE)

      fireEvent.click(await banner())

      expect(onShowAll).toHaveBeenCalledTimes(1)
    })

    it('a click on the banner opens the pane, with one pin', async () => {
      const { onShowAll } = renderPinnedBar([ONE])

      fireEvent.click(await banner())

      expect(onShowAll).toHaveBeenCalledTimes(1)
    })

    it('a click on the banner opens no quick menu, with several pins', async () => {
      renderPinnedBar(FIVE)

      fireEvent.click(await banner())
      await new Promise(resolve => setTimeout(resolve, 50))

      expect(screen.queryByRole('menu')).toBeNull()
      expect(screen.queryByText('Pinned · 5')).toBeNull()
      expect(screen.queryAllByTestId('pinned-list-item')).toHaveLength(0)
    })

    it('a click on the banner opens no quick menu, with one pin', async () => {
      renderPinnedBar([ONE])

      fireEvent.click(await banner())
      await new Promise(resolve => setTimeout(resolve, 50))

      expect(screen.queryByRole('menu')).toBeNull()
    })

    it('the banner no longer tells it opens a menu', async () => {
      renderPinnedBar(FIVE)

      const bar = await banner()
      expect(bar.getAttribute('aria-haspopup')).not.toBe('menu')
      expect(bar.getAttribute('aria-haspopup')).not.toBe('true')
    })
  })
})
