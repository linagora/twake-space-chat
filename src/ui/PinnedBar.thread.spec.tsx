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

// The pinned banner of a thread (ThreadPanel), where there is no side pane
// to list the pins: its behaviour stays the one of D851 (Clément,
// 2026-11-28, banner « A3 », menu « M1 »), while a room now opens its pane
// (2026-11-29). One pin: a click goes to it. Several: a click opens the
// quick menu « Pinned · N », a numbered row per pin (first line, author ·
// age), the shown one selected; a row goes to its message, which the
// banner then shows. No list button, no « See all »: there is no pane.
// Only the pins of that thread show (D438).

/** Two hours ago: the row says « 2 hours ago ». */
const SENT_AT = Date.now() - 2 * 3_600_000

const ROOT = '$root'

/** The query of the address: what the conversation reads to show a message. */
const mockSetSearchParams = jest.fn()
/** The message the address names (`?event=`), if any. */
let mockAddress = ''
jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(mockAddress), mockSetSearchParams]
}))

function renderThreadBar(
  /** The pins, the last pinned first (the order of the banner). */
  pinned: readonly Message[],
  { lang = 'en' }: { lang?: 'en' | 'fr' } = {}
): { analytics: InMemoryAnalytics } {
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
  renderWithTheme(
    <I18nProvider lang={lang}>
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider
          value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
        >
          {/* As ThreadPanel renders it: a thread, no `onShowAll` */}
          <PinnedBar roomId="!r" threadId={ROOT} />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  return { analytics }
}

/** A reply of the thread, pinned. */
const pin = (word: string, extra: Partial<Message> = {}): Message =>
  ({
    ...aMessage({
      id: `$${word}`,
      senderName: 'Bob',
      text: `Pin ${word}`,
      sentAt: SENT_AT,
      ...extra
    }),
    threadId: ROOT
  }) as Message
const ONE = pin('one')
const TWO = [ONE, pin('two')]
const THREE = [...TWO, pin('three')]
/** The order of the banner, « 1/5 » to « 5/5 ». */
const FIVE = [...THREE, pin('four'), pin('five')]

const banner = (): Promise<HTMLElement> => screen.findByTestId('pinned-banner')

const segments = (): HTMLElement[] =>
  within(screen.getByTestId('pinned-banner')).queryAllByTestId('pinned-segment')

const activeSegments = (): HTMLElement[] =>
  segments().filter(segment => segment.getAttribute('aria-current') === 'true')

async function openMenu(): Promise<HTMLElement> {
  fireEvent.click(await banner())
  return screen.findByRole('menu')
}

const rows = (): HTMLElement[] => screen.getAllByRole('menuitem')

const isSelected = (row: HTMLElement): boolean =>
  row.getAttribute('aria-selected') === 'true' ||
  row.classList.contains('Mui-selected')

function rowOf(text: string): HTMLElement {
  const row = rows().find(element => element.textContent.includes(text))
  if (!row) throw new Error(`no row with ${text}`)
  return row
}

const menuClosed = (): Promise<void> =>
  waitFor(() => {
    expect(screen.queryByRole('menu')).toBeNull()
  })

afterEach(() => {
  mockSetSearchParams.mockReset()
  mockAddress = ''
})

describe('PinnedBar in a thread (no side pane)', () => {
  it('shows nothing when no message of the thread is pinned', async () => {
    renderThreadBar([])

    await waitFor(() => {
      expect(screen.queryByTestId('pinned-banner')).toBeNull()
    })
  })

  it('shows only the pins of its thread, not those of the room or of another thread', async () => {
    renderThreadBar([
      aMessage({ id: '$main', text: 'In the room', sentAt: SENT_AT }),
      {
        ...aMessage({ id: '$other', text: 'Other thread', sentAt: SENT_AT }),
        threadId: '$elsewhere'
      } as Message,
      ONE
    ])

    const bar = await banner()
    expect(bar.textContent).toContain('Pin one')
    // One pin of the thread: no counter, one segment
    expect(within(bar).queryByText(/\d+\/\d+/)).toBeNull()
    expect(segments()).toHaveLength(1)
  })

  it('has no list button and no other control than the banner', async () => {
    renderThreadBar(FIVE)

    await banner()
    expect(
      screen.queryByRole('button', { name: 'All pinned messages' })
    ).toBeNull()
    expect(screen.getAllByRole('button')).toEqual([
      screen.getByTestId('pinned-banner')
    ])
  })

  it('shows the pin the address opened elsewhere (`?event=`), with its counter', async () => {
    mockAddress = 'event=%24three'
    renderThreadBar(FIVE)

    const bar = await banner()
    expect(bar.textContent).toContain('Pin three')
    expect(within(bar).getByText('3/5', { exact: true })).toBeTruthy()
  })

  it('keeps that pin after the address forgets the message', async () => {
    mockAddress = 'event=%24three'
    renderThreadBar(FIVE)

    await waitFor(async () => {
      expect((await banner()).textContent).toContain('Pin three')
    })
    mockAddress = ''
    // Any render reads the address again: open the menu, then close it
    const menu = await openMenu()
    fireEvent.keyDown(menu, { key: 'Escape' })
    await menuClosed()

    const bar = await banner()
    expect(bar.textContent).toContain('Pin three')
    expect(within(bar).getByText('3/5', { exact: true })).toBeTruthy()
  })

  describe('one pin', () => {
    it('goes to the message on a click, and opens no menu', async () => {
      const { analytics } = renderThreadBar([ONE])

      fireEvent.click(await banner())

      expect(mockSetSearchParams).toHaveBeenCalledWith({
        event: '$one',
        thread: ROOT
      })
      expect(analytics.events).toContainEqual(
        expect.objectContaining({ name: 'pinned_message_opened', roomId: '!r' })
      )
      await new Promise(resolve => setTimeout(resolve, 50))
      expect(screen.queryByRole('menu')).toBeNull()
    })

    it('does not tell the banner it opens a menu', async () => {
      renderThreadBar([ONE])

      const bar = await banner()
      expect(bar.getAttribute('aria-haspopup')).toBeNull()
      expect(bar.getAttribute('aria-expanded')).toBeNull()
    })
  })

  describe('quick menu (several pins)', () => {
    it('tells the banner it opens a menu, closed until a click', async () => {
      renderThreadBar(FIVE)

      const bar = await banner()
      expect(bar.getAttribute('aria-haspopup')).toMatch(/^(true|menu)$/)
      expect(bar.getAttribute('aria-expanded')).toBe('false')
    })

    it('opens on a click on the banner, without going anywhere, and says so on the banner', async () => {
      renderThreadBar(FIVE)

      const bar = await banner()
      await openMenu()

      expect(mockSetSearchParams).not.toHaveBeenCalled()
      expect(bar.getAttribute('aria-expanded')).toBe('true')
    })

    it('is headed and named « Pinned · 5 »', async () => {
      renderThreadBar(FIVE)

      await openMenu()

      expect(screen.getByRole('menu', { name: 'Pinned · 5' })).toBeTruthy()
      expect(screen.getByText('Pinned · 5', { exact: true })).toBeTruthy()
    })

    it('is headed and named « Épinglés · 5 » in French', async () => {
      renderThreadBar(FIVE, { lang: 'fr' })

      await openMenu()

      expect(screen.getByRole('menu', { name: 'Épinglés · 5' })).toBeTruthy()
      expect(screen.getByText('Épinglés · 5', { exact: true })).toBeTruthy()
    })

    it('numbers its rows 1 to 5 in the order of the banner, the last pinned first', async () => {
      renderThreadBar(FIVE)

      await openMenu()

      const all = rows()
      expect(all).toHaveLength(5)
      all.forEach((row, index) => {
        expect(row.textContent).toContain(FIVE[index]?.text)
        expect(within(row).getByText(String(index + 1))).toBeTruthy()
      })
    })

    it('shows on each row its author and when it was sent: « Bob · 2 hours ago »', async () => {
      renderThreadBar(TWO)

      await openMenu()

      const age = formatAge(SENT_AT, Date.now(), 'en')
      expect(age).toBe('2 hours ago')
      expect(rowOf('Pin one').textContent).toContain(`Bob · ${age}`)
    })

    it('shows on each row the first line of the message only', async () => {
      renderThreadBar([pin('multi', { text: 'First line\nSecond line' }), ONE])

      await openMenu()

      expect(rowOf('First line').textContent).not.toContain('Second line')
    })

    it('shows the file name of a pinned file', async () => {
      renderThreadBar([
        pin('file', {
          text: 'caption',
          attachment: { name: 'photo.png' } as never
        }),
        ONE
      ])

      await openMenu()

      expect(within(rowOf('photo.png')).getByText('photo.png')).toBeTruthy()
    })

    it('writes the author with the capital of a name, as the cards do', async () => {
      renderThreadBar([pin('lower', { senderName: 'alice' }), ONE])

      await openMenu()

      const name = rowOf('Pin lower').querySelector('.capitalised-name')
      expect(name?.textContent).toMatch(/^alice/)
    })

    it('marks as selected the row of the message the banner shows', async () => {
      renderThreadBar(FIVE)

      await openMenu()

      expect(rows().filter(isSelected)).toEqual([rowOf('Pin one')])
    })

    it('has no « See all »: there is no pane in a thread', async () => {
      renderThreadBar(FIVE)

      await openMenu()

      expect(screen.queryByText('See all')).toBeNull()
      expect(screen.queryByText('Tout voir')).toBeNull()
      expect(rows()).toHaveLength(5)
    })

    it('goes to the message of a row in the window of its thread, and closes', async () => {
      const { analytics } = renderThreadBar(FIVE)

      await openMenu()
      fireEvent.click(rowOf('Pin three'))

      expect(mockSetSearchParams).toHaveBeenCalledWith({
        event: '$three',
        thread: ROOT
      })
      expect(analytics.events).toContainEqual(
        expect.objectContaining({ name: 'pinned_message_opened', roomId: '!r' })
      )
      await menuClosed()
      expect((await banner()).getAttribute('aria-expanded')).toBe('false')
    })

    it('then shows that message in the banner: its text, its counter, its segment', async () => {
      renderThreadBar(FIVE)

      await openMenu()
      fireEvent.click(rowOf('Pin three'))

      const bar = await banner()
      await waitFor(() => {
        expect(within(bar).getByText('3/5', { exact: true })).toBeTruthy()
      })
      expect(bar.textContent).toContain('Pin three')
      expect(bar.textContent).not.toContain('Pin one')
      expect(activeSegments()).toEqual([segments()[2]])
    })

    it('then selects that row when it opens again', async () => {
      renderThreadBar(FIVE)

      await openMenu()
      fireEvent.click(rowOf('Pin two'))
      await menuClosed()
      await openMenu()

      expect(rows().filter(isSelected)).toEqual([rowOf('Pin two')])
    })

    it('closes on Escape, goes nowhere, and keeps the banner as it was', async () => {
      renderThreadBar(FIVE)

      const menu = await openMenu()
      fireEvent.keyDown(menu, { key: 'Escape' })

      await menuClosed()
      expect(mockSetSearchParams).not.toHaveBeenCalled()
      const bar = await banner()
      expect(within(bar).getByText('1/5')).toBeTruthy()
      expect(bar.getAttribute('aria-expanded')).toBe('false')
    })

    it('closes on a click away from it, and goes nowhere', async () => {
      renderThreadBar(FIVE)

      await openMenu()
      // The invisible backdrop of the menu catches a click outside it
      const backdrop = document.querySelector('.MuiBackdrop-root')
      if (!backdrop) throw new Error('no backdrop behind the menu')
      fireEvent.click(backdrop)

      await menuClosed()
      expect(mockSetSearchParams).not.toHaveBeenCalled()
    })

    describe('keyboard', () => {
      it('puts the focus on the selected row when it opens', async () => {
        renderThreadBar(FIVE)

        await openMenu()

        await waitFor(() => {
          expect(document.activeElement).toBe(rowOf('Pin one'))
        })
      })

      it('moves to the next row with the down arrow and opens it with Enter', async () => {
        renderThreadBar(FIVE)

        const menu = await openMenu()
        await waitFor(() => {
          expect(document.activeElement).toBe(rowOf('Pin one'))
        })
        fireEvent.keyDown(menu, { key: 'ArrowDown' })
        expect(document.activeElement).toBe(rowOf('Pin two'))
        fireEvent.keyDown(rowOf('Pin two'), { key: 'Enter' })

        expect(mockSetSearchParams).toHaveBeenCalledWith({
          event: '$two',
          thread: ROOT
        })
        await menuClosed()
      })

      it('gives the focus back to the banner on Escape', async () => {
        renderThreadBar(FIVE)

        const bar = await banner()
        bar.focus()
        const menu = await openMenu()
        fireEvent.keyDown(menu, { key: 'Escape' })

        await menuClosed()
        await waitFor(() => {
          expect(document.activeElement).toBe(bar)
        })
      })
    })
  })
})
