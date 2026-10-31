import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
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

async function openedInMs(
  fixtures: Parameters<Parameters<typeof test>[1]>[0],
  name: string
): Promise<number> {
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
  const startedAt = Date.now()
  await openRoom(fixtures, name)
  await expect(screen.getByTestId('message').first()).toBeVisible({
    timeout: 30_000
  })
  return Date.now() - startedAt
}

test(
  'a room opens on its first message within its budget',
  { tags: ['perf'], timeout: 180_000 },
  async fixtures => {
    isSeeded =
      (await findRoomId('Perf space', 'perf').catch(() => null)) !== null
    test.skip(!isSeeded, 'run scripts/seed-large.mjs first')
    const ms = await openedInMs(fixtures, NORMAL_ROOM)
    console.log(`normal room: first message in ${String(ms)} ms`)
    expect(ms).toBeLessThan(NORMAL_OPEN_MS)
  }
)

test(
  'a room whose sync window holds no message opens within its budget',
  { tags: ['perf'], timeout: 180_000 },
  async fixtures => {
    const roomId = await findRoomId(EMPTY_WINDOW_ROOM, 'perf').catch(() => null)
    isSeeded = roomId !== null
    test.skip(!isSeeded, 'run scripts/seed-empty-window.mjs first')
    const ms = await openedInMs(fixtures, EMPTY_WINDOW_ROOM)
    console.log(
      `room with 30 state events last: first message in ${String(ms)} ms`
    )
    expect(ms).toBeLessThan(EMPTY_WINDOW_OPEN_MS)
  }
)

test('opening a room records the twake-chat:room-open measure', async fixtures => {
  const { browser, screen } = fixtures
  await signIn(fixtures)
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
