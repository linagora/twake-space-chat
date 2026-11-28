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
import { formatAge } from './format'

// The pinned banner under the header of a room and its quick menu
// (Clément, 2026-11-28, banner « A » + « A3 », menu « M1 »): a stepper of
// one segment per pin on the left (4 at most, as Telegram), « Pinned
// message » and a separate « 1/5 », no button on the right; one pin: a
// click goes to it; several: a click opens the quick menu, « Pinned · N »,
// each row numbered, its first line, author · relative date, the shown one
// selected, and « See all » at its foot, which opens the side pane.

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

async function openMenu(): Promise<HTMLElement> {
  fireEvent.click(await banner())
  return screen.findByRole('menu')
}

const rows = (): HTMLElement[] => screen.getAllByTestId('pinned-list-item')

const isSelected = (row: HTMLElement): boolean =>
  row.getAttribute('aria-selected') === 'true' ||
  row.classList.contains('Mui-selected')

function rowOf(text: string): HTMLElement {
  const row = rows().find(element => element.textContent.includes(text))
  if (!row) throw new Error(`no row with ${text}`)
  return row
}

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

    it('has no button beside it: the banner is the only control', async () => {
      renderPinnedBar(FIVE)

      await banner()
      expect(screen.queryByTestId('pinned-list')).toBeNull()
      expect(
        screen.queryByRole('button', { name: 'All pinned messages' })
      ).toBeNull()
      // The chevron, if any, is drawn for the eye alone
      expect(screen.getAllByRole('button')).toEqual([
        screen.getByTestId('pinned-banner')
      ])
    })
  })

  describe('one pin', () => {
    it('goes to the message on a click, and opens no menu', async () => {
      const { analytics, onShowAll } = renderPinnedBar([ONE])

      fireEvent.click(await banner())

      expect(mockSetSearchParams).toHaveBeenCalledWith({ event: '$one' })
      expect(analytics.events).toContainEqual(
        expect.objectContaining({
          name: 'pinned_message_opened',
          roomId: '!r'
        })
      )
      expect(screen.queryByRole('menu')).toBeNull()
      expect(onShowAll).not.toHaveBeenCalled()
    })
  })

  describe('quick menu', () => {
    it('opens on a click on the banner when several are pinned, without going anywhere', async () => {
      const { onShowAll } = renderPinnedBar(FIVE)

      await openMenu()

      expect(mockSetSearchParams).not.toHaveBeenCalled()
      // The side pane opens from the foot of the menu, not from the banner
      expect(onShowAll).not.toHaveBeenCalled()
    })

    it('opens in a thread too, where there is no side pane', async () => {
      renderPinnedBar(TWO, { withShowAll: false })

      expect(await openMenu()).toBeTruthy()
      expect(rows()).toHaveLength(2)
    })

    it('tells the banner it opens a menu', async () => {
      renderPinnedBar(FIVE)

      const bar = await banner()
      expect(bar.getAttribute('aria-haspopup')).toMatch(/^(true|menu)$/)
      fireEvent.click(bar)
      await screen.findByRole('menu')
      expect(bar.getAttribute('aria-expanded')).toBe('true')
    })

    it('is headed « Pinned · 5 »', async () => {
      renderPinnedBar(FIVE)

      await openMenu()

      expect(screen.getByText('Pinned · 5', { exact: true })).toBeTruthy()
    })

    // ui-auditor, 2026-11-28: a menu without a name is announced as « menu »
    it('is named « Pinned · 5 » for a screen reader', async () => {
      renderPinnedBar(FIVE)

      fireEvent.click(await banner())

      expect(
        await screen.findByRole('menu', { name: 'Pinned · 5' })
      ).toBeTruthy()
    })

    it('is named « Épinglés · 5 » in French', async () => {
      renderPinnedBar(FIVE, { lang: 'fr' })

      fireEvent.click(await banner())

      expect(
        await screen.findByRole('menu', { name: 'Épinglés · 5' })
      ).toBeTruthy()
    })

    it('is headed « Épinglés · 5 » in French', async () => {
      renderPinnedBar(FIVE, { lang: 'fr' })

      await openMenu()

      expect(screen.getByText('Épinglés · 5', { exact: true })).toBeTruthy()
    })

    it('numbers its rows 1 to 5 in the order of the banner, the last pinned first', async () => {
      renderPinnedBar(FIVE)

      await openMenu()

      const all = rows()
      expect(all).toHaveLength(5)
      all.forEach((row, index) => {
        expect(row.textContent).toContain(FIVE[index]?.text)
        expect(within(row).getByText(String(index + 1))).toBeTruthy()
      })
    })

    it('shows on each row the first line of the message', async () => {
      renderPinnedBar([
        aMessage({
          id: '$multi',
          senderName: 'Bob',
          text: 'First line\nSecond line',
          sentAt: SENT_AT
        }),
        ONE
      ])

      await openMenu()

      const row = rowOf('First line')
      expect(row.textContent).not.toContain('Second line')
    })

    it('keeps the text and the author line of each row on one line each', async () => {
      renderPinnedBar(FIVE)

      await openMenu()

      const row = within(rowOf('Pin one'))
      const oneLine = (text: string | RegExp): string =>
        getComputedStyle(row.getByText(text)).whiteSpace
      expect(oneLine('Pin one')).toBe('nowrap')
      expect(oneLine(/ · /)).toBe('nowrap')
    })

    it('shows the file name of a pinned file', async () => {
      renderPinnedBar([
        aMessage({
          id: '$file',
          senderName: 'Bob',
          text: 'caption',
          attachment: { name: 'photo.png' } as never,
          sentAt: SENT_AT
        }),
        ONE
      ])

      await openMenu()

      expect(within(rowOf('photo.png')).getByText('photo.png')).toBeTruthy()
    })

    it('shows on each row its author and when it was sent: « Bob · 2 hours ago »', async () => {
      renderPinnedBar(TWO)

      await openMenu()

      const age = formatAge(SENT_AT, Date.now(), 'en')
      expect(age).toBe('2 hours ago')
      expect(rowOf('Pin one').textContent).toContain(`Bob · ${age}`)
    })

    // ui-auditor, 2026-11-28: the cards of the pane said « Alice », the menu
    // « alice »; a name takes its capital wherever it shows (D209)
    it('writes the author as the cards of the pane do, with the capital of a name', async () => {
      renderPinnedBar([
        aMessage({
          id: '$lower',
          senderName: 'alice',
          text: 'Pin lower',
          sentAt: SENT_AT
        }),
        ONE
      ])

      await openMenu()

      const name = rowOf('Pin lower').querySelector('.capitalised-name')
      expect(name?.textContent).toMatch(/^alice/)
    })

    it('marks as selected the row of the message the banner shows', async () => {
      renderPinnedBar(FIVE)

      await openMenu()

      expect(rows().filter(isSelected)).toEqual([rowOf('Pin one')])
    })

    it('goes to the message of a row, and closes', async () => {
      const { analytics } = renderPinnedBar(FIVE)

      await openMenu()
      fireEvent.click(rowOf('Pin three'))

      expect(mockSetSearchParams).toHaveBeenCalledWith({ event: '$three' })
      expect(analytics.events).toContainEqual(
        expect.objectContaining({
          name: 'pinned_message_opened',
          roomId: '!r'
        })
      )
      await waitFor(() => {
        expect(screen.queryByRole('menu')).toBeNull()
      })
    })

    it('opens a reply pinned in a thread in the window of its thread', async () => {
      renderPinnedBar([
        {
          ...aMessage({ id: '$reply', text: 'In the thread' }),
          threadId: '$root'
        } as Message,
        ONE
      ])

      await openMenu()
      fireEvent.click(rowOf('In the thread'))

      expect(mockSetSearchParams).toHaveBeenCalledWith({
        event: '$reply',
        thread: '$root'
      })
    })

    it('then shows that message in the banner: its text, its counter, its segment', async () => {
      renderPinnedBar(FIVE)

      await openMenu()
      fireEvent.click(rowOf('Pin three'))

      const bar = within(await banner())
      await waitFor(() => {
        expect(bar.getByText('3/5', { exact: true })).toBeTruthy()
      })
      expect((await banner()).textContent).toContain('Pin three')
      expect((await banner()).textContent).not.toContain('Pin one')
      expect(activeSegments()).toHaveLength(1)
      expect(activeSegments()).toEqual([segments()[2]])
    })

    it('then selects that row when it opens again', async () => {
      renderPinnedBar(FIVE)

      await openMenu()
      fireEvent.click(rowOf('Pin two'))
      await waitFor(() => {
        expect(screen.queryByRole('menu')).toBeNull()
      })
      await openMenu()

      expect(rows().filter(isSelected)).toEqual([rowOf('Pin two')])
    })

    it('closes on Escape and goes nowhere', async () => {
      renderPinnedBar(FIVE)

      const menu = await openMenu()
      fireEvent.keyDown(menu, { key: 'Escape' })

      await waitFor(() => {
        expect(screen.queryByRole('menu')).toBeNull()
      })
      expect(mockSetSearchParams).not.toHaveBeenCalled()
      expect(within(await banner()).getByText('1/5')).toBeTruthy()
    })

    it('opens the side pane of every pin from « See all » at its foot', async () => {
      const { onShowAll } = renderPinnedBar(FIVE)

      await openMenu()
      fireEvent.click(screen.getByText('See all', { exact: true }))

      expect(onShowAll).toHaveBeenCalledTimes(1)
      expect(mockSetSearchParams).not.toHaveBeenCalled()
    })

    it('says « Tout voir » in French', async () => {
      const { onShowAll } = renderPinnedBar(FIVE, { lang: 'fr' })

      await openMenu()
      fireEvent.click(screen.getByText('Tout voir', { exact: true }))

      expect(onShowAll).toHaveBeenCalledTimes(1)
    })

    it('has no « See all » where there is no side pane (a thread)', async () => {
      renderPinnedBar(TWO, { withShowAll: false })

      await openMenu()

      expect(screen.queryByText('See all')).toBeNull()
    })
  })
})
