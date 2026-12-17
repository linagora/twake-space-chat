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

import { PinnedView } from './PinnedView'
import { ChatAppProvider } from './chatAppContext'
import { formatTime } from './format'
import { ToastHost } from './toasts'

const SENT_AT = new Date(2020, 0, 15, 14, 30).getTime()

const mockSetSearchParams = jest.fn()
jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), mockSetSearchParams]
}))

function renderPinnedView(
  pinned: readonly Message[] = [],
  {
    canChange = true,
    lang = 'en'
  }: { canChange?: boolean; lang?: 'en' | 'fr' } = {}
): {
  repository: InMemoryChatRepository
  analytics: InMemoryAnalytics
  onShown: jest.Mock
} {
  const repository = new InMemoryChatRepository({ messages: { '!r': pinned } })
  repository.pinnedIds.set('!r', pinned.map(message => message.id).toReversed())
  repository.canChangePins = canChange
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics
  })
  const onShown = jest.fn()
  renderWithTheme(
    <I18nProvider lang={lang}>
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider
          value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
        >
          <PinnedView roomId="!r" onBack={() => undefined} onShown={onShown} />
          <ToastHost />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  return { repository, analytics, onShown }
}

const cards = (): Promise<HTMLElement[]> =>
  screen.findAllByTestId('pinned-view-item')

async function cardOf(text: string): Promise<HTMLElement> {
  const all = await cards()
  const card = all.find(element => element.textContent.includes(text))
  if (!card) throw new Error(`no card with ${text}`)
  return card
}

const pin = (word: string): Message =>
  aMessage({
    id: `$${word}`,
    senderName: 'Bob',
    text: `Pin ${word}`,
    sentAt: SENT_AT
  })
const ONE = pin('one')
const FIVE = [ONE, ...['two', 'three', 'four', 'five'].map(pin)]

const PLAN = aMessage({
  id: '$plan',
  senderName: 'Bob',
  text: '### Plan of the day\n- [ ] Call the bank\n- [ ] Review the PR',
  html: '<h3>Plan of the day</h3><ul><li>[ ] Call the bank</li><li>[ ] Review the PR</li></ul>',
  sentAt: SENT_AT
})

const LONG = aMessage({
  id: '$long',
  senderName: 'Bob',
  text: Array.from({ length: 10 }, (_, i) => `Line ${String(i + 1)}`).join(
    '\n'
  ),
  sentAt: SENT_AT
})

function bodiesOverflow(): void {
  jest.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(400)
  jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(60)
}

afterEach(() => {
  jest.restoreAllMocks()
  mockSetSearchParams.mockReset()
})

describe('PinnedView', () => {
  describe('header', () => {
    it('has the bar of the side pane with its back arrow', () => {
      renderPinnedView(FIVE)

      const bar = within(screen.getByTestId('pane-header'))
      expect(bar.getByRole('button', { name: 'Back' })).toBeTruthy()
    })

    it('titles the pane with the number of pinned messages', async () => {
      renderPinnedView(FIVE)

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Pinned · 5' })
      ).toBeTruthy()
    })

    it('titles the pane in French: « Épinglés · 5 »', async () => {
      renderPinnedView(FIVE, { lang: 'fr' })

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Épinglés · 5' })
      ).toBeTruthy()
    })
  })

  describe('card', () => {
    it('shows one card per pinned message', async () => {
      renderPinnedView(FIVE)

      expect(await cards()).toHaveLength(5)
    })

    it('shows the author and the date and time of the message', async () => {
      renderPinnedView([ONE])

      const card = within(await cardOf('Pin one'))
      expect(card.getByText('Bob')).toBeTruthy()
      const time = formatTime(SENT_AT, 'en')
      const date = card.getByText(content => content.includes(time))
      expect(date.textContent).toContain('15')
      expect(date.textContent).not.toContain('Bob')
    })

    it('numbers the cards 1 to 5 in the order of the banner, the last pinned first', async () => {
      renderPinnedView(FIVE)

      const all = await cards()
      expect(
        all.map(card => FIVE.find(m => card.textContent.includes(m.text))?.id)
      ).toEqual(FIVE.map(m => m.id))
      all.forEach((card, index) => {
        expect(within(card).getByText(String(index + 1))).toBeTruthy()
      })
    })

    it('keeps the headings and task lists of a message, as its bubble shows them', async () => {
      renderPinnedView([PLAN])

      const card = within(await cardOf('Plan of the day'))
      expect(
        card.getByRole('heading', { name: 'Plan of the day' })
      ).toBeTruthy()
      const tasks = card.getAllByRole('listitem')
      expect(tasks.map(task => task.textContent)).toEqual([
        '[ ] Call the bank',
        '[ ] Review the PR'
      ])
      expect(card.queryByText(/###/)).toBeNull()
    })

    it('shows the text of a message without formatting as it was written', async () => {
      renderPinnedView([ONE])

      expect(within(await cardOf('Pin one')).getByText('Pin one')).toBeTruthy()
    })

    it('shows the file name of a pinned file', async () => {
      renderPinnedView([
        aMessage({
          id: '$file',
          senderName: 'Bob',
          text: 'caption',
          attachment: { name: 'photo.png' } as never,
          sentAt: SENT_AT
        })
      ])

      expect(
        within(await cardOf('photo.png')).getByText('photo.png')
      ).toBeTruthy()
    })
  })

  describe('long message', () => {
    it('offers « Read all » on a message longer than 3 lines', async () => {
      bodiesOverflow()
      renderPinnedView([LONG])

      const card = within(await cardOf('Line 1'))
      const readAll = await card.findByRole('button', { name: 'Read all' })
      expect(readAll.getAttribute('aria-expanded')).toBe('false')
    })

    it('« Read all » opens the whole message in place, then reads « Show less »', async () => {
      bodiesOverflow()
      const { onShown } = renderPinnedView([LONG])

      const card = within(await cardOf('Line 1'))
      fireEvent.click(await card.findByRole('button', { name: 'Read all' }))

      const showLess = card.getByRole('button', { name: 'Show less' })
      expect(showLess.getAttribute('aria-expanded')).toBe('true')
      expect(card.queryByRole('button', { name: 'Read all' })).toBeNull()
      expect(card.getByText(/Line 10/)).toBeTruthy()
      expect(onShown).not.toHaveBeenCalled()
      expect(mockSetSearchParams).not.toHaveBeenCalled()
    })

    it('« Show less » folds the message back to 3 lines', async () => {
      bodiesOverflow()
      renderPinnedView([LONG])

      const card = within(await cardOf('Line 1'))
      fireEvent.click(await card.findByRole('button', { name: 'Read all' }))
      fireEvent.click(card.getByRole('button', { name: 'Show less' }))

      expect(
        card
          .getByRole('button', { name: 'Read all' })
          .getAttribute('aria-expanded')
      ).toBe('false')
    })

    it('« Read all » controls the body of the message it opens', async () => {
      bodiesOverflow()
      renderPinnedView([LONG])

      const card = within(await cardOf('Line 1'))
      const readAll = await card.findByRole('button', { name: 'Read all' })
      const id = readAll.getAttribute('aria-controls')
      expect(id).toBeTruthy()
      const body = document.getElementById(id ?? '')
      expect(body?.textContent).toContain('Line 1')
      expect(body?.textContent).toContain('Line 10')
      expect(body?.contains(readAll)).toBe(false)
    })

    it('offers no « Read all » on a message that fits in 3 lines', async () => {
      renderPinnedView([ONE])

      const card = within(await cardOf('Pin one'))
      expect(card.queryByRole('button', { name: 'Read all' })).toBeNull()
    })
  })

  describe('card actions', () => {
    it('draws « Unpin » and « Go to message » as icons, named for a screen reader', async () => {
      renderPinnedView([ONE])

      const card = within(await cardOf('Pin one'))
      for (const name of ['Unpin', 'Go to message']) {
        const button = card.getByRole('button', { name })
        expect(button.textContent).not.toContain(name)
      }
    })

    it('shows the name of an icon action in its tooltip on hover', async () => {
      renderPinnedView([ONE])

      const card = within(await cardOf('Pin one'))
      fireEvent.mouseOver(card.getByRole('button', { name: 'Go to message' }))

      const tooltip = await screen.findByRole(
        'tooltip',
        { hidden: true },
        { timeout: 3000 }
      )
      expect(tooltip.textContent).toBe('Go to message')
    })

    it('keeps « Read all » a written button', async () => {
      bodiesOverflow()
      renderPinnedView([LONG])

      const card = within(await cardOf('Line 1'))
      const readAll = await card.findByRole('button', { name: 'Read all' })
      expect(readAll.textContent).toBe('Read all')
    })
  })

  describe('Go to message', () => {
    it('shows the message in the conversation and gives the pane way', async () => {
      const { analytics, onShown } = renderPinnedView(FIVE)

      const card = within(await cardOf('Pin two'))
      fireEvent.click(card.getByRole('button', { name: 'Go to message' }))

      expect(mockSetSearchParams).toHaveBeenCalledWith({ event: '$two' })
      expect(onShown).toHaveBeenCalledTimes(1)
      expect(analytics.events).toContainEqual(
        expect.objectContaining({
          name: 'pinned_message_opened',
          roomId: '!r'
        })
      )
    })

    it('opens a reply pinned in a thread in the window of its thread', async () => {
      renderPinnedView([
        {
          ...aMessage({ id: '$reply', text: 'In the thread' }),
          threadId: '$root'
        } as Message
      ])

      const card = within(await cardOf('In the thread'))
      fireEvent.click(card.getByRole('button', { name: 'Go to message' }))

      expect(mockSetSearchParams).toHaveBeenCalledWith({
        thread: '$root',
        event: '$reply'
      })
    })
  })

  describe('a click on the card', () => {
    it('on its text, shows the message in the conversation and gives the pane way', async () => {
      const { analytics, onShown } = renderPinnedView(FIVE)

      const card = within(await cardOf('Pin two'))
      fireEvent.click(card.getByText('Pin two'))

      expect(mockSetSearchParams).toHaveBeenCalledWith({ event: '$two' })
      expect(onShown).toHaveBeenCalledTimes(1)
      expect(analytics.events).toContainEqual(
        expect.objectContaining({
          name: 'pinned_message_opened',
          roomId: '!r'
        })
      )
    })

    it('on its author, goes to the message too', async () => {
      const { onShown } = renderPinnedView([ONE])

      const card = within(await cardOf('Pin one'))
      fireEvent.click(card.getByText('Bob'))

      expect(mockSetSearchParams).toHaveBeenCalledWith({ event: '$one' })
      expect(onShown).toHaveBeenCalledTimes(1)
    })

    it('on its edge, out of any text, goes to the message too', async () => {
      const { onShown } = renderPinnedView([ONE])

      fireEvent.click(await cardOf('Pin one'))

      expect(mockSetSearchParams).toHaveBeenCalledWith({ event: '$one' })
      expect(onShown).toHaveBeenCalledTimes(1)
    })

    it('of a file, goes to the message too', async () => {
      const { onShown } = renderPinnedView([
        aMessage({
          id: '$file',
          senderName: 'Bob',
          text: 'caption',
          attachment: { name: 'photo.png' } as never,
          sentAt: SENT_AT
        })
      ])

      fireEvent.click(within(await cardOf('photo.png')).getByText('photo.png'))

      expect(mockSetSearchParams).toHaveBeenCalledWith({ event: '$file' })
      expect(onShown).toHaveBeenCalledTimes(1)
    })

    it('of a reply pinned in a thread, opens it in the window of its thread', async () => {
      renderPinnedView([
        {
          ...aMessage({ id: '$reply', text: 'In the thread' }),
          threadId: '$root'
        } as Message
      ])

      fireEvent.click(
        within(await cardOf('In the thread')).getByText('In the thread')
      )

      expect(mockSetSearchParams).toHaveBeenCalledWith({
        thread: '$root',
        event: '$reply'
      })
    })

    it('« Go to message » goes there once, not twice with the card', async () => {
      const { onShown } = renderPinnedView([ONE])

      const card = within(await cardOf('Pin one'))
      fireEvent.click(card.getByRole('button', { name: 'Go to message' }))

      expect(mockSetSearchParams).toHaveBeenCalledTimes(1)
      expect(onShown).toHaveBeenCalledTimes(1)
    })

    it('Unpin unpins and does not go to the message', async () => {
      const { repository, onShown } = renderPinnedView(FIVE)

      const card = within(await cardOf('Pin three'))
      fireEvent.click(card.getByRole('button', { name: 'Unpin' }))

      await waitFor(() => {
        expect(repository.pinnedIds.get('!r')).toEqual(
          ['$one', '$two', '$four', '$five'].toReversed()
        )
      })
      expect(mockSetSearchParams).not.toHaveBeenCalled()
      expect(onShown).not.toHaveBeenCalled()
    })

    it('« Read all » opens the text and does not go to the message', async () => {
      bodiesOverflow()
      const { onShown } = renderPinnedView([LONG])

      const card = within(await cardOf('Line 1'))
      fireEvent.click(await card.findByRole('button', { name: 'Read all' }))

      expect(card.getByRole('button', { name: 'Show less' })).toBeTruthy()
      expect(mockSetSearchParams).not.toHaveBeenCalled()
      expect(onShown).not.toHaveBeenCalled()
    })

    it('« Show less » folds the text and does not go to the message', async () => {
      bodiesOverflow()
      const { onShown } = renderPinnedView([LONG])

      const card = within(await cardOf('Line 1'))
      fireEvent.click(await card.findByRole('button', { name: 'Read all' }))
      fireEvent.click(card.getByRole('button', { name: 'Show less' }))

      expect(card.getByRole('button', { name: 'Read all' })).toBeTruthy()
      expect(mockSetSearchParams).not.toHaveBeenCalled()
      expect(onShown).not.toHaveBeenCalled()
    })
  })

  describe('Unpin', () => {
    it('unpins that message alone', async () => {
      const { repository } = renderPinnedView(FIVE)

      const card = within(await cardOf('Pin three'))
      fireEvent.click(card.getByRole('button', { name: 'Unpin' }))

      await waitFor(() => {
        expect(repository.pinnedIds.get('!r')).toEqual(
          ['$one', '$two', '$four', '$five'].toReversed()
        )
      })
    })

    it('takes the card out of the pane and the count down', async () => {
      renderPinnedView(FIVE)

      const card = within(await cardOf('Pin three'))
      fireEvent.click(card.getByRole('button', { name: 'Unpin' }))

      await waitFor(async () => {
        expect(await cards()).toHaveLength(4)
      })
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
        'Pinned · 4'
      )
    })

    it('says so when the unpin fails, and keeps the card', async () => {
      const { repository } = renderPinnedView(FIVE)
      repository.failSendingWith('request_failed')

      const card = within(await cardOf('Pin three'))
      fireEvent.click(card.getByRole('button', { name: 'Unpin' }))

      const notice = await screen.findByTestId('message-notice')
      expect(notice.textContent).toContain('The action failed.')
      expect(await cards()).toHaveLength(5)
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
        'Pinned · 5'
      )
    })

    it('does not offer Unpin to who may not change the pins', async () => {
      renderPinnedView(FIVE, { canChange: false })

      const card = within(await cardOf('Pin one'))
      const unpin = card.queryByRole('button', { name: 'Unpin' })
      expect(unpin === null || unpin.hasAttribute('disabled')).toBe(true)
    })
  })
})
