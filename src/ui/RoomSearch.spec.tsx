/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { I18n } from 'twake-i18n'

import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomSearch } from './RoomSearch'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined]
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
const mockApp = {
  tracking: { trackUiAction: () => undefined },
  members: { fetchMembers: () => Promise.resolve([]) },
  messages: {
    searchMessages: jest.fn<
      Promise<unknown>,
      [string, { query: string }, string, string?]
    >(),
    searchOlderMessages: jest.fn<
      Promise<unknown>,
      [string, unknown, AbortSignal, (readonly string[])?]
    >()
  }
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({ app: mockApp, accountKey: 'account' })
}))

const hits = (from: number, to: number): unknown[] =>
  Array.from({ length: to - from + 1 }, (_, index) => ({
    roomId: '!a',
    messageId: `$m${String(from + index)}`,
    senderId: '@zed:x',
    senderName: 'Zed',
    text: `tulips ${String(from + index)}`,
    sentAt: 1000 - from - index,
    hasFile: false
  }))

const page = (
  messages: unknown[],
  next: string | null = null,
  { isComplete = true, isServerAsked = true } = {}
): object => ({
  ok: true,
  messages,
  isComplete,
  isServerAsked,
  next
})

function answer(pages: (after?: string) => object): void {
  mockApp.messages.searchMessages.mockImplementation(
    (_roomId, _filter, _input, after) => Promise.resolve(pages(after))
  )
}

function search(text: string): void {
  const input = screen.getByTestId('room-search')
  fireEvent.change(input, { target: { value: text } })
  fireEvent.submit(input.closest('form') ?? input)
}

function open(): void {
  // The SearchBar of twake-mui reads its own words from twake-i18n
  renderWithTheme(
    <I18n
      lang="en"
      defaultLang="en"
      dictRequire={() => ({})}
      polyglot={null}
      context={null}
    >
      <QueryClientProvider client={new QueryClient()}>
        <RoomSearch roomId="!a" onShown={() => undefined} />
      </QueryClientProvider>
    </I18n>
  )
  search('tulips')
}

const rows = (): number => screen.queryAllByTestId('search-result').length
const rowsBecome = (count: number): Promise<void> =>
  waitFor(() => {
    expect(rows()).toBe(count)
  })
const more = (): HTMLElement => screen.getByTestId('search-more')

describe('the search of a room, every message found', () => {
  beforeEach(() => {
    mockApp.messages.searchMessages.mockReset()
  })

  it('shows 20 results, then the following ones on « Show more »', async () => {
    answer(() => page(hits(1, 30)))
    open()
    await rowsBecome(20)
    expect(more().closest('button')).not.toBeNull()

    fireEvent.click(more())

    await rowsBecome(30)
    expect(screen.queryByTestId('search-more')).toBeNull()
  })

  it('offers no « Show more » when everything is shown', async () => {
    answer(() => page(hits(1, 20)))
    open()

    await rowsBecome(20)
    expect(screen.queryByTestId('search-more')).toBeNull()
  })

  it('asks the next page of the server once the held ones are all shown, each message once', async () => {
    answer(after =>
      after === 'page2' ? page(hits(25, 40)) : page(hits(1, 25), 'page2')
    )
    open()
    await rowsBecome(20)

    fireEvent.click(more())
    await rowsBecome(25)
    expect(mockApp.messages.searchMessages).toHaveBeenCalledTimes(1)

    fireEvent.click(more())

    await rowsBecome(40)
    expect(mockApp.messages.searchMessages).toHaveBeenLastCalledWith(
      '!a',
      expect.objectContaining({ query: 'tulips' }),
      expect.any(String),
      'page2'
    )
    expect(screen.queryByTestId('search-more')).toBeNull()
  })

  it('starts again at 20 for another search', async () => {
    answer(() => page(hits(1, 30)))
    open()
    await rowsBecome(20)
    fireEvent.click(more())
    await rowsBecome(30)

    search('tulip')

    await rowsBecome(20)
  })

  it('keeps what is shown, and « Show more », when the next page fails', async () => {
    mockApp.messages.searchMessages.mockImplementation(
      (_roomId, _filter, _input, after) =>
        after
          ? Promise.reject(new Error('offline'))
          : Promise.resolve(page(hits(1, 5), 'page2'))
    )
    open()
    await rowsBecome(5)

    fireEvent.click(more())
    await act(() => Promise.resolve())

    expect(rows()).toBe(5)
    expect(more()).toBeTruthy()
  })

  it.each([
    ['held results', hits(1, 30), null, 20],
    ['a page of the server', hits(1, 5), 'page2', 5]
  ])(
    'moves the keyboard focus to the first row added when the last « Show more », for %s, goes away',
    async (_, first, next, firstAdded) => {
      answer(after => (after ? page(hits(6, 8)) : page(first, next)))
      open()
      await rowsBecome(firstAdded)
      const button = more()
      button.focus()
      expect(document.activeElement).toBe(button)

      fireEvent.click(button)

      await waitFor(() => {
        expect(screen.queryByTestId('search-more')).toBeNull()
        expect(document.activeElement).toBe(
          screen.getAllByTestId('search-result')[firstAdded]
        )
      })
    }
  )
})

describe('the search of a room, on a history not wholly read by this device', () => {
  const sentence = (): HTMLElement | null =>
    screen.queryByText('info.searchIncomplete', { exact: false })
  const olderButton = (): HTMLElement =>
    screen.getByRole('button', { name: 'info.searchOlder' })

  beforeEach(() => {
    mockApp.messages.searchMessages.mockReset()
  })

  it.each([
    ['leaves out', true],
    ['shows', false]
  ])(
    '%s « only the recent history » beside results when the server searched is %s, and still offers older messages',
    async (_, isServerAsked) => {
      answer(() => page(hits(1, 3), null, { isComplete: false, isServerAsked }))
      open()

      await rowsBecome(3)

      expect(sentence() === null).toBe(isServerAsked)
      expect(olderButton()).toBeTruthy()
    }
  )

  it.each([true, false])(
    'says only the recent history was searched when nothing is found, server searched: %s',
    async isServerAsked => {
      answer(() => page([], null, { isComplete: false, isServerAsked }))
      open()

      await screen.findByTestId('search-empty')

      expect(sentence()).not.toBeNull()
      expect(olderButton()).toBeTruthy()
    }
  )
})

describe('the search of a room, « Show more » on pages that add nothing new', () => {
  beforeEach(() => {
    mockApp.messages.searchMessages.mockReset()
  })

  const nextAfter = (after: string): string =>
    `p${String(Number(after[1]) + 1)}`

  it('goes on to the page that has a new message', async () => {
    answer(after => {
      if (!after) return page(hits(1, 5), 'p1')
      return after === 'p3'
        ? page(hits(6, 8))
        : page(hits(1, 5), nextAfter(after))
    })
    open()
    await rowsBecome(5)

    fireEvent.click(more())

    await rowsBecome(8)
  })

  it('asks 5 pages at most for one press', async () => {
    answer(after => page(hits(1, 5), after ? nextAfter(after) : 'p1'))
    open()
    await rowsBecome(5)

    fireEvent.click(more())
    await act(() => new Promise<void>(resolve => setTimeout(resolve, 50)))

    expect(mockApp.messages.searchMessages).toHaveBeenCalledTimes(1 + 5)
    expect(more()).toBeTruthy()
  })
})

describe('the search of a room, after « Search older »', () => {
  beforeEach(() => {
    mockApp.messages.searchMessages.mockReset()
    mockApp.messages.searchOlderMessages.mockReset()
    mockApp.messages.searchOlderMessages.mockResolvedValue({
      ok: true,
      messages: hits(100, 100),
      isComplete: false,
      stop: 'found'
    })
  })

  const searchOlder = (): void => {
    fireEvent.click(screen.getByRole('button', { name: 'info.searchOlder' }))
  }
  const olderRow = (): Promise<unknown> =>
    waitFor(() => {
      expect(
        screen
          .queryAllByTestId('search-result')
          .some(row => row.textContent.includes('tulips 100'))
      ).toBe(true)
    })
  const partial = (messages: unknown[], next: string | null = null): object =>
    page(messages, next, { isComplete: false })

  it.each([
    ['', null],
    [', the server having more', 'page2']
  ])('shows the older message found beyond 20 results%s', async (_, next) => {
    answer(() => partial(hits(1, 30), next))
    open()
    await rowsBecome(20)

    searchOlder()

    await olderRow()
  })

  it('keeps the unfolded rows unfolded', async () => {
    answer(() => partial(hits(1, 30)))
    open()
    await rowsBecome(20)
    fireEvent.click(more())
    await rowsBecome(30)

    searchOlder()

    await olderRow()
    expect(rows()).toBe(31)
  })

  it('tells the older search which messages are on screen', async () => {
    answer(() => partial(hits(1, 3)))
    open()
    await rowsBecome(3)

    searchOlder()
    await olderRow()

    expect(mockApp.messages.searchOlderMessages.mock.calls[0]?.[3]).toEqual([
      '$m1',
      '$m2',
      '$m3'
    ])
  })

  it('starts again at 20 for a new query', async () => {
    answer(() => partial(hits(1, 30)))
    open()
    await rowsBecome(20)
    fireEvent.click(more())
    await rowsBecome(30)
    searchOlder()
    await olderRow()

    search('tulip')

    await rowsBecome(20)
  })
})
