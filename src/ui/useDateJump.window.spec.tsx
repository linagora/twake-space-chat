/** @jest-environment jsdom */
import '@/test/textEncoderGlobal'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import { Profiler, type ReactElement, useRef, useState } from 'react'
import { BrowserRouter, useSearchParams } from 'react-router'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type ChatView } from '@/application/useCases/fetchChatView'
import { TIMELINE_PAGE } from '@/domain/timelineWindow'
import { aMessage } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { ChatAppProvider } from './chatAppContext'
import { useTimelineHistory } from './useTimelineHistory'
import { BEGINNING_DATE } from './useTimelineJumps'

/**
 * « Jump to the beginning » then « Jump to latest » (issue #1357): while the
 * server has not named the first message, the date 1970-01-01 must not widen
 * the window over the ~300 messages kept: the room keeps mounting one page
 * (TIMELINE_PAGE), as it did before the press. The real hook of the list
 * (useTimelineHistory: window, jumps) on the real router.
 *
 * `BENCH_JUMP=1 npx jest src/ui/useDateJump.window.spec.tsx` prints the
 * peak of mounted rows and the render time of 5 round trips (median).
 */

const KEPT = 300
const FIRST = '$first'
const T0 = Date.UTC(2026, 0, 1)
const info = {
  roomId: '!r:test',
  name: 'Room',
  avatarUrl: null,
  memberCount: 2,
  description: null,
  shareAlias: null,
  notificationLevel: 'all' as const
}
const viewOf = (ids: string[], from: number): ChatView => ({
  info,
  messages: ids.map((id, index) =>
    aMessage({ id, sentAt: from + index * 60_000 })
  ),
  lines: [],
  hasOlderMessages: true,
  hasNewerMessages: false
})
const LATEST = viewOf(
  Array.from({ length: KEPT }, (_, index) => `$m${String(index)}`),
  T0
)
/** The view around the first message of the room, as the jump loads it. */
const AROUND_FIRST: ChatView = {
  ...viewOf(
    [FIRST, ...Array.from({ length: 19 }, (_, index) => `$f${String(index)}`)],
    Date.UTC(2020, 0, 1)
  ),
  hasOlderMessages: false,
  // Far back: the latest messages are below it
  hasNewerMessages: true
}

if (typeof PointerEvent === 'undefined') {
  Object.assign(window, { PointerEvent: class extends MouseEvent {} })
}

const repository = new InMemoryChatRepository({})
const app = createChatApp({
  ...chatPorts(repository),
  roomManagement: new InMemoryRoomManagement(),
  encryption: new InMemoryEncryption({ validKey: 'k' }),
  verification: new InMemoryEncryption({ validKey: 'k' }),
  analytics: new InMemoryAnalytics()
})

const stats = { peak: 0, ms: 0 }
const onRender = (
  _id: string,
  _phase: string,
  actualDuration: number
): void => {
  stats.ms += actualDuration
  stats.peak = Math.max(
    stats.peak,
    document.querySelectorAll('[data-row]').length
  )
}

function Row({ id }: { id: string }): ReactElement {
  const until = performance.now() + 0.3
  while (performance.now() < until) {
    // a bubble costs a little to draw
  }
  return <p data-row data-testid={`row-${id}`} />
}

function Room(): ReactElement {
  const [params, setParams] = useSearchParams()
  const [anchor, setAnchor] = useState<string | null>(null)
  const scroller = useRef(document.createElement('div'))
  const { shown } = useTimelineHistory({
    roomId: info.roomId,
    view: anchor ? AROUND_FIRST : LATEST,
    focusEventId: params.get('event'),
    anchorEventId: anchor,
    onAnchor: setAnchor,
    scroller
  })
  return (
    <Profiler id="room" onRender={onRender}>
      <button
        onClick={() => {
          setParams({ date: BEGINNING_DATE })
        }}
      >
        beginning
      </button>
      <button
        onClick={() => {
          setAnchor(null)
          setParams({})
        }}
      >
        latest
      </button>
      {shown.messages.map(message => (
        <Row key={message.id} id={message.id} />
      ))}
    </Profiler>
  )
}

const settle = async (ms: number): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms))
  })

async function roundTrip(): Promise<{ peak: number; ms: number }> {
  stats.peak = 0
  stats.ms = 0
  let name: (id: string | null) => void = () => undefined
  const firstMessage = new Promise<string | null>(resolve => {
    name = resolve
  })
  window.history.replaceState(null, '', '/')
  jest
    .spyOn(repository, 'fetchFirstMessageId')
    .mockImplementation(() => firstMessage)
  const { unmount } = render(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:x' }}>
        <BrowserRouter>
          <Room />
        </BrowserRouter>
      </ChatAppProvider>
    </QueryClientProvider>
  )
  expect(screen.getByTestId('row-$m299')).toBeTruthy()
  act(() => {
    screen.getByRole('button', { name: 'beginning' }).click()
  })
  // The server has not answered yet
  await settle(100)
  await act(async () => {
    name(FIRST)
    await firstMessage
  })
  await waitFor(() => {
    expect(screen.getByTestId(`row-${FIRST}`)).toBeTruthy()
  })
  act(() => {
    screen.getByRole('button', { name: 'latest' }).click()
  })
  await waitFor(() => {
    expect(screen.getByTestId('row-$m299')).toBeTruthy()
  })
  const result = { ...stats }
  unmount()
  return result
}

describe('« Jump to the beginning » then « Jump to latest » (#1357)', () => {
  it('mounts one page of messages while the server names the first one, and ends on the right messages', async () => {
    const { peak } = await roundTrip()
    expect(peak).toBeLessThanOrEqual(TIMELINE_PAGE)
  }, 30000)

  const bench = process.env.BENCH_JUMP ? it : it.skip
  bench(
    'bench: 5 round trips',
    async () => {
      const runs: { peak: number; ms: number }[] = []
      for (let i = 0; i < 5; i++) runs.push(await roundTrip())
      const median = (values: number[]): number =>
        [...values].sort((a, b) => a - b)[2] ?? 0
      console.info(
        `BENCH peak rows ${String(median(runs.map(r => r.peak)))}, render ${median(runs.map(r => r.ms)).toFixed(0)} ms (median of 5)`
      )
    },
    120000
  )
})
