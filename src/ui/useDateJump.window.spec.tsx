/** @jest-environment jsdom */
import '@/test/textEncoderGlobal'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import { Profiler, type ReactElement, useEffect, useState } from 'react'
import { BrowserRouter, useSearchParams } from 'react-router'

import { type ChatView } from '@/application/useCases/fetchChatView'
import { TIMELINE_PAGE } from '@/domain/timelineWindow'
import { aMessage } from '@/test/builders'

import { BEGINNING_DATE, dayStartOf, useDateJump } from './useTimelineJumps'
import { useTimelineWindow } from './useTimelineWindow'

/**
 * « Jump to the beginning » then « Jump to latest » (issue #1357): while the
 * server has not named the first message, the date 1970-01-01 must not widen
 * the window over the ~300 messages kept: the room keeps mounting one page
 * (TIMELINE_PAGE), as it did before the press. The real window
 * (useTimelineWindow) and the real jump (useDateJump) on the real router.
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
const AROUND_FIRST = viewOf(
  [FIRST, ...Array.from({ length: 19 }, (_, index) => `$f${String(index)}`)],
  Date.UTC(2020, 0, 1)
)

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

function Room({
  firstMessage
}: {
  firstMessage: Promise<string | null>
}): ReactElement {
  const [params, setParams] = useSearchParams()
  const [anchor, setAnchor] = useState<string | null>(null)
  const view = anchor ? AROUND_FIRST : LATEST
  const event = params.get('event')
  const focusDate = params.get('date')
  useDateJump({
    focusDate,
    view,
    readOlderPage: () => Promise.resolve(),
    readFirstMessageId: () => firstMessage
  })
  // The link jump: a message not held is reached by a view around it
  useEffect(() => {
    if (event === FIRST) setAnchor(FIRST)
  }, [event])
  const { shown } = useTimelineWindow({
    roomId: info.roomId,
    shown: { messages: view.messages, lines: view.lines },
    reach: { ids: [event], since: dayStartOf(focusDate) },
    anchor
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
  const { unmount } = render(
    <QueryClientProvider client={new QueryClient()}>
      <BrowserRouter>
        <Room firstMessage={firstMessage} />
      </BrowserRouter>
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
