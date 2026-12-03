/** @jest-environment jsdom */
import '@/test/textEncoderGlobal'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import { type ReactElement, useState } from 'react'
import { BrowserRouter, useSearchParams } from 'react-router'

import { type ChatView } from '@/application/useCases/fetchChatView'
import { type Message } from '@/domain/message'
import { aMessage } from '@/test/builders'

import { BEGINNING_DATE, useDateJump } from './useTimelineJumps'

/**
 * « Jump to the beginning » (D319, D628, issue #1357): the server is asked
 * ONCE for the first message, then the view lands on it. Run on the real
 * router of the app (BrowserRouter), whose navigations go through a React
 * transition: the address the jump writes is rendered after the renders the
 * mutation causes, which the mocked address of ChatPane.spec.tsx hides.
 */

const DAY = 86_400_000
const message = (id: string, sentAt: number): Message =>
  aMessage({ id, sentAt })
const viewOf = (messages: Message[]): ChatView => ({
  info: {
    roomId: '!r:test',
    name: 'Room',
    avatarUrl: null,
    memberCount: 2,
    description: null,
    shareAlias: null,
    notificationLevel: 'all'
  },
  messages,
  lines: [],
  hasOlderMessages: true,
  hasNewerMessages: false
})
const HELD = viewOf([message('$m1000', Date.UTC(2026, 0, 1))])
/** The answer of the server: a few milliseconds. */
const later = async <T,>(value: T): Promise<T> =>
  new Promise(resolve => {
    setTimeout(() => {
      resolve(value)
    }, 4)
  })
const settle = async (ms: number): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms))
  })
const address = (): string | null => screen.getByTestId('address').textContent

/** A bubble that takes 2 ms to draw: a room of hundreds yields to urgent renders. */
function Slow(): ReactElement {
  const until = performance.now() + 2
  while (performance.now() < until) {
    // busy
  }
  return <i />
}
function Room(): ReactElement {
  const [params] = useSearchParams()
  return (
    <div data-room={params.toString()}>
      {Array.from({ length: 60 }, (_, index) => (
        <Slow key={index} />
      ))}
    </div>
  )
}

function Jumper({
  view,
  readOlderPage = async () => later(undefined),
  readFirstMessageId
}: {
  view: ChatView
  readOlderPage?: () => Promise<void>
  readFirstMessageId: () => Promise<string | null>
}): ReactElement {
  const [params, setParams] = useSearchParams()
  useDateJump({
    focusDate: params.get('date'),
    view,
    readOlderPage,
    readFirstMessageId
  })
  return (
    <>
      <p data-testid="address">{params.toString()}</p>
      <Room />
      <button
        onClick={() => {
          setParams({ date: BEGINNING_DATE })
        }}
      >
        beginning
      </button>
    </>
  )
}

function open(at: string, ui: ReactElement): void {
  window.history.replaceState(null, '', at)
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BrowserRouter>{ui}</BrowserRouter>
    </QueryClientProvider>
  )
}

describe('« Jump to the beginning » on the real router', () => {
  it('asks the server once for the first message and ends on it', async () => {
    const readFirstMessageId = jest.fn(async () =>
      later<string | null>('$first')
    )
    open(
      `/?date=${BEGINNING_DATE}`,
      <Jumper view={HELD} readFirstMessageId={readFirstMessageId} />
    )

    await waitFor(
      () => {
        expect(address()).toBe('event=%24first')
      },
      { timeout: 9000 }
    )
    // A loop asks again every few milliseconds: leave it the time to show
    await settle(500)
    expect(readFirstMessageId).toHaveBeenCalledTimes(1)
    expect(address()).toBe('event=%24first')
  }, 15000)

  it('a second jump to the beginning, after the first ended, asks once again', async () => {
    const readFirstMessageId = jest.fn(async () =>
      later<string | null>('$first')
    )
    open(
      `/?date=${BEGINNING_DATE}`,
      <Jumper view={HELD} readFirstMessageId={readFirstMessageId} />
    )
    await waitFor(
      () => {
        expect(address()).toBe('event=%24first')
      },
      { timeout: 9000 }
    )
    await settle(500)

    act(() => {
      screen.getByRole('button', { name: 'beginning' }).click()
    })
    await waitFor(() => {
      expect(readFirstMessageId.mock.calls.length).toBeGreaterThanOrEqual(2)
    })
    await settle(500)
    expect(readFirstMessageId).toHaveBeenCalledTimes(2)
    expect(address()).toBe('event=%24first')
  }, 30000)
})

describe('« Jump to the beginning » when the server names no message', () => {
  it('lands on the oldest message held', async () => {
    const view = viewOf([
      message('$a', Date.UTC(2026, 0, 1)),
      message('$b', Date.UTC(2026, 0, 2))
    ])
    open(
      `/?date=${BEGINNING_DATE}`,
      <Jumper view={view} readFirstMessageId={async () => later(null)} />
    )

    await waitFor(() => {
      expect(address()).toBe('event=%24a')
    })
  })
})

describe('« Jump to the beginning » when the server fails', () => {
  it('tells the reader and leaves the date, so that a new press asks again', async () => {
    const onFailed = jest.fn()
    const view = viewOf([message('$a', Date.UTC(2026, 0, 1))])
    function Failing(): ReactElement {
      const [params] = useSearchParams()
      useDateJump({
        focusDate: params.get('date'),
        view,
        readOlderPage: async () => later(undefined),
        readFirstMessageId: async () => Promise.reject(new Error('offline')),
        onFailed
      })
      return <p data-testid="address">{params.toString()}</p>
    }
    open(`/?date=${BEGINNING_DATE}`, <Failing />)

    await waitFor(() => {
      expect(address()).toBe('')
    })
    expect(onFailed).toHaveBeenCalledTimes(1)
  })
})

describe('« Go to a date » on the real router', () => {
  /** Each page read back adds one message, a month older. */
  function Paging({ count }: { count: jest.Mock }): ReactElement {
    const [held, setHeld] = useState([message('$m0', Date.UTC(2026, 0, 1))])
    const readOlderPage = async (): Promise<void> => {
      count()
      await later(undefined)
      setHeld(now => [
        message(`$o${String(now.length)}`, (now[0]?.sentAt ?? 0) - 30 * DAY),
        ...now
      ])
    }
    return (
      <Jumper
        view={viewOf(held)}
        readOlderPage={readOlderPage}
        readFirstMessageId={async () => later(null)}
      />
    )
  }

  it('reads back only the pages that reach the day, no more', async () => {
    const count = jest.fn()
    open('/?date=2025-09-15', <Paging count={count} />)

    await waitFor(
      () => {
        expect(address()).toMatch(/^event=/)
      },
      { timeout: 9000 }
    )
    await settle(500)
    // 2026-01-01 back to 2025-09-15: four months of one message each, 4 pages
    expect(count).toHaveBeenCalledTimes(4)
  }, 15000)

  it('a date older than any page the server gives stops after 20 pages, on the oldest message', async () => {
    const count = jest.fn()
    open('/?date=2020-01-01', <Paging count={count} />)

    await waitFor(
      () => {
        expect(address()).toMatch(/^event=/)
      },
      { timeout: 20000 }
    )
    await settle(500)
    expect(count).toHaveBeenCalledTimes(20)
    // $m0 plus 20 pages: the oldest is the last one read back
    expect(address()).toBe('event=%24o20')
  }, 30000)

  it('a day after the last message lands on the last message before it', async () => {
    const readOlderPage = jest.fn(async () => later(undefined))
    const view = viewOf([
      message('$a', Date.UTC(2026, 0, 1)),
      message('$b', Date.UTC(2026, 0, 2))
    ])
    open(
      '/?date=2026-06-01',
      <Jumper
        view={view}
        readOlderPage={readOlderPage}
        readFirstMessageId={async () => later(null)}
      />
    )

    await waitFor(() => {
      expect(address()).toBe('event=%24b')
    })
    expect(readOlderPage).not.toHaveBeenCalled()
  })
})
