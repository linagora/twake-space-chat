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

// The pinned banner under the header of a room (Clément, 2026-11-28, banner
// « A » + « A3 »): a stepper of one segment per pin on the left (4 at most,
// as Telegram), « Pinned message » and a separate « 1/5 ».
// Clément, 2026-11-29 (reverses the quick menu « M1 » and « no button on the
// right » of D851): the list icon is back on the right of the banner, as
// before #1500, and opens the pane of the pins; a click on the banner opens
// that pane too, whatever the number of pins, with no quick menu.

/** Two hours ago: the row says « 2 hours ago ». */
const SENT_AT = Date.now() - 2 * 3_600_000

/** The query of the address: what the conversation reads to show a message. */
const mockSetSearchParams = jest.fn()
jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), mockSetSearchParams]
}))

function renderPinnedBar(
  /** The pins, the last pinned first (the order of the banner). */
  pinned: readonly Message[],
  {
    lang = 'en',
    withShowAll = true
  }: { lang?: 'en' | 'fr'; withShowAll?: boolean } = {}
): { analytics: InMemoryAnalytics; onShowAll: jest.Mock } {
  const repository = new InMemoryChatRepository({ messages: { '!r': pinned } })
  // The fake keeps the last pinned last and serves it first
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
/** The order of the banner, « 1/5 » to « 5/5 ». */
const FIVE = [...THREE, pin('four'), pin('five')]

const banner = (): Promise<HTMLElement> => screen.findByTestId('pinned-banner')

const segments = (): HTMLElement[] =>
  within(screen.getByTestId('pinned-banner')).queryAllByTestId('pinned-segment')

/** The segments marked as the one of the shown message. */
const activeSegments = (): HTMLElement[] =>
  segments().filter(segment => segment.getAttribute('aria-current') === 'true')

afterEach(() => {
  mockSetSearchParams.mockReset()
})

describe('PinnedBar', () => {
  it('shows nothing when no message is pinned', async () => {
    renderPinnedBar([])

    // The pins come from a query: let it settle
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
      // Two pieces of text, not « Pinned message 1 of 5 »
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

    // ui-auditor, 2026-11-28: « 1/5 » is read as a date by a screen reader
    it('reads its counter « 1 of 5 » to a screen reader, never « 1/5 », while the eye still sees « 1/5 »', async () => {
      renderPinnedBar(FIVE)

      const bar = await banner()
      // Not « -1 of 5 » nor « 11 of 5 »: the number stands alone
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
      // On its right: after the banner in the order of the page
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

  /*
   * Need of 2026-11-29 (Clément, reverses the quick menu of D851): the list
   * icon on the right of the banner opens the pane of the pins on the right;
   * a click on the banner itself opens that pane directly, whatever the
   * number of pins: no quick menu (« Pinned · N ») any more.
   */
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
      // Let a menu that would open have its time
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
