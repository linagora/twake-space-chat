import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn, type Fixtures } from './flows'
import { openRoomMedian, recordPerf } from './perfRecord'
import { findRoomId } from './rooms'

/**
 * Time from the click on a room to its first message (docs/performance.md):
 * the first paint waits for neither the probe of older history nor the
 * reading back of a sync window of state events. On the `perf` account of
 * `scripts/seed-large.mjs`; the second room comes from
 * `scripts/seed-empty-window.mjs` and its test skips without it. Run with
 * `npx e2e run perf-room-open` (tag `perf`). The ceilings are generous.
 */
const NORMAL_ROOM = 'Perf 5000'
const EMPTY_WINDOW_ROOM = 'Perf empty window'
const NORMAL_OPEN_MS = 1500
const EMPTY_WINDOW_OPEN_MS = 3000
const ROOM_COUNT = 300

let isSeeded = true

afterEach(async ({ browser }) => {
  if (isSeeded) await expectNoAxeViolations(browser)
})

/** Measured in the page (perfRecord.ts), not through the driver. */
async function openedInMs(
  fixtures: Fixtures,
  name: string
): Promise<{ firstMessageMs: number; longTasksMs: number }> {
  const { browser, screen } = fixtures
  await signIn(fixtures, 'perf')
  const rows = screen.getByTestId('room-row')
  for (let page = 0; page < 10; page += 1) {
    if ((await rows.count()) >= ROOM_COUNT + 1) break
    await browser.evaluate(() => {
      const list = document.querySelector('[data-testid="room-list"]')
      if (list) list.scrollTop = list.scrollHeight
    })
    await new Promise(resolve => setTimeout(resolve, 1000))
  }
  await expect
    .poll(() => rows.count(), { timeout: 60_000 })
    .toBeGreaterThanOrEqual(ROOM_COUNT + 1)
  await new Promise(resolve => setTimeout(resolve, 3000))
  const opened = await openRoomMedian(fixtures, name)
  await expect(screen.getByTestId('message').first()).toBeVisible({
    timeout: 30_000
  })
  return opened
}

test(
  'a room opens on its first message within its budget',
  { tags: ['perf'], timeout: 180_000 },
  async ({ app, browser, screen }) => {
    isSeeded =
      (await findRoomId('Perf space', 'perf').catch(() => null)) !== null
    test.skip(!isSeeded, 'run scripts/seed-large.mjs first')
    const { firstMessageMs: ms, longTasksMs } = await openedInMs(
      { app, browser, screen },
      NORMAL_ROOM
    )
    console.log(`normal room: first message in ${ms.toFixed(0)} ms`)
    recordPerf('room_open_normal', ms, 'ms')
    recordPerf('room_open_normal_long_tasks', longTasksMs, 'ms')
    expect(ms).toBeGreaterThan(0)
    expect(ms).toBeLessThan(NORMAL_OPEN_MS)
  }
)

test(
  'a room whose sync window holds no message opens within its budget',
  { tags: ['perf'], timeout: 180_000 },
  async ({ app, browser, screen }) => {
    const roomId = await findRoomId(EMPTY_WINDOW_ROOM, 'perf').catch(() => null)
    isSeeded = roomId !== null
    test.skip(!isSeeded, 'run scripts/seed-empty-window.mjs first')
    const { firstMessageMs: ms, longTasksMs } = await openedInMs(
      { app, browser, screen },
      EMPTY_WINDOW_ROOM
    )
    console.log(
      `room with 30 state events last: first message in ${ms.toFixed(0)} ms`
    )
    recordPerf('room_open_empty_window', ms, 'ms')
    recordPerf('room_open_empty_window_long_tasks', longTasksMs, 'ms')
    expect(ms).toBeGreaterThan(0)
    expect(ms).toBeLessThan(EMPTY_WINDOW_OPEN_MS)
  }
)

test('opening a room records the twake-chat:room-open measure', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })
  await screen.getByTestId('room-row').first().click()
  await expect
    .poll(
      () =>
        browser.evaluate(
          () => performance.getEntriesByName('twake-chat:room-open').length
        ),
      { timeout: 30_000 }
    )
    .toBeGreaterThan(0)
})
