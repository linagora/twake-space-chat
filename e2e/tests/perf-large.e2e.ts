import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn, type Fixtures } from './flows'
import { recordPerf } from './perfRecord'
import { findRoomId } from './rooms'

/**
 * Budgets of a large account (docs/performance.md): the `perf` user with a
 * space of 300 channels and a room of 5 000 messages, seeded by
 * `scripts/seed-large.mjs`. Skipped when that account is not seeded; run with
 * `npx e2e run perf-large` (tag `perf`). The ceilings are the measures of
 * the reference machine times 1.5.
 */
const ROOM_COUNT = 300
const ROOM_LIST_MS = 1000
const ALL_ROOMS_MS = 5000
const HEAP_AT_REST_MB = 190
const LONG_TASKS_AT_REST_MS = 100
const ROOM_SWITCHES = 6
const LONG_TASKS_PER_SWITCH_MS = 50
const HISTORY_PAGES = 10
const HISTORY_PAGE_MS = 750
const SEARCH_MS = 1000
const FIRST_DECRYPTED_MS = 1000
const FIRST_PAGE_DECRYPTED_MS = 1500
const HEAP_AFTER_ENCRYPTED_MB = 170
const ENCRYPTED_ROOM = 'Perf 5000 encrypted'

/**
 * The ceilings below are those of the production image (E2E_APP_URL, the
 * image of scripts/e2e-image.sh): the dev server is slower, so without it the
 * measure is logged and recorded, not capped (as D409 does for CI).
 */
const hasCeilings = Boolean(process.env.E2E_APP_URL)

// A skipped test (no large account) opens no page: nothing for axe to check
let isSeeded = true

afterEach(async ({ browser }) => {
  if (isSeeded) await expectNoAxeViolations(browser)
})

/** Skips the test, and its axe check, when the seed it needs is missing. */
function skipUnlessSeeded(isThere: boolean, script: string): void {
  isSeeded = isThere
  test.skip(!isThere, `run scripts/${script} first`)
}

async function hasLargeAccount(): Promise<boolean> {
  return (await findRoomId('Perf space', 'perf').catch(() => null)) !== null
}

/** Scrolls the room list to its end until every room of the account is in. */
async function scrollToEveryRoom({
  browser,
  screen
}: Pick<Fixtures, 'browser' | 'screen'>): Promise<void> {
  const rows = screen.getByTestId('room-row')
  for (let page = 0; page < 10; page += 1) {
    if ((await rows.count()) >= ROOM_COUNT + 1) break
    await browser.evaluate(() => {
      const list = document.querySelector('[data-testid="room-list"]')
      if (list) list.scrollTop = list.scrollHeight
    })
    await new Promise(resolve => setTimeout(resolve, 1000))
  }
  // The space, its 300 channels and the encrypted room, at least
  await expect
    .poll(() => rows.count(), { timeout: 60_000 })
    .toBeGreaterThanOrEqual(ROOM_COUNT + 1)
}

test(
  'the room list of a 300-room account shows within its budget',
  { tags: ['perf'] },
  async ({ app, browser, screen }) => {
    skipUnlessSeeded(await hasLargeAccount(), 'seed-large.mjs')
    await signIn({ app, browser, screen }, 'perf')
    await expect(screen.getByTestId('room-row').first()).toBeVisible({
      timeout: 60_000
    })
    const shownAt = await browser.evaluate(
      () =>
        performance.getEntriesByName('twake-chat:room-list')[0]?.startTime ?? -1
    )
    // The list comes by pages of 100 as the reader scrolls: the whole account
    const startedAt = Date.now()
    await scrollToEveryRoom({ browser, screen })
    const allRoomsMs = Date.now() - startedAt

    console.log(
      `time to the room list, 300 rooms: ${shownAt.toFixed(0)} ms; every room scrolled to in ${String(allRoomsMs)} ms more`
    )
    recordPerf('room_list_300', shownAt, 'ms')
    recordPerf('room_list_300_all_rooms', allRoomsMs, 'ms')
    expect(shownAt).toBeGreaterThan(0)
    if (hasCeilings) {
      expect(shownAt).toBeLessThan(ROOM_LIST_MS)
      expect(allRoomsMs).toBeLessThan(ALL_ROOMS_MS)
    }
  }
)

test(
  'a 300-room account at rest stays within its memory and CPU budgets',
  { tags: ['perf'] },
  async ({ app, browser, screen }) => {
    skipUnlessSeeded(await hasLargeAccount(), 'seed-large.mjs')
    await signIn({ app, browser, screen }, 'perf')
    await scrollToEveryRoom({ browser, screen })

    // Ten seconds of rest, then the heap (Chrome only, enough for a budget)
    // and the main thread over five seconds: long tasks (> 50 ms) and the
    // lag of a 50 ms timer, which a busy page delays
    const measured = await browser.evaluate(async () => {
      await new Promise(resolve => setTimeout(resolve, 10_000))
      const heap =
        (performance as { memory?: { usedJSHeapSize: number } }).memory
          ?.usedJSHeapSize ?? -1
      let longTasksMs = 0
      const observer = new PerformanceObserver(list => {
        for (const entry of list.getEntries()) longTasksMs += entry.duration
      })
      observer.observe({ type: 'longtask' })
      let lagMs = 0
      let expected = performance.now() + 50
      await new Promise<void>(resolve => {
        const timer = setInterval(() => {
          const now = performance.now()
          lagMs += Math.max(0, now - expected)
          expected = now + 50
        }, 50)
        setTimeout(() => {
          clearInterval(timer)
          resolve()
        }, 5000)
      })
      observer.disconnect()
      return { heapMb: heap / 1_048_576, longTasksMs, lagMs }
    })

    console.log(
      `at rest, 300 rooms: heap ${measured.heapMb.toFixed(0)} MB, long tasks ${measured.longTasksMs.toFixed(0)} ms / 5 s, timer lag ${measured.lagMs.toFixed(0)} ms / 5 s`
    )
    recordPerf('heap_rest_300', measured.heapMb, 'MB')
    recordPerf('long_tasks_rest_300', measured.longTasksMs, 'ms')
    expect(measured.heapMb).toBeGreaterThan(0)
    expect(measured.heapMb).toBeLessThan(HEAP_AT_REST_MB)
    expect(measured.longTasksMs).toBeLessThan(LONG_TASKS_AT_REST_MS)
  }
)

test(
  'a room switch in a 300-room account keeps the main thread within its budget',
  { tags: ['perf'] },
  async ({ app, browser, screen }) => {
    skipUnlessSeeded(await hasLargeAccount(), 'seed-large.mjs')
    await signIn({ app, browser, screen }, 'perf')
    const rows = screen.getByTestId('room-row')
    await expect
      .poll(() => rows.count(), { timeout: 60_000 })
      .toBeGreaterThan(ROOM_SWITCHES)
    await new Promise(resolve => setTimeout(resolve, 5000))

    // The long tasks (> 50 ms) of six switches, each given a second to
    // settle: a switch draws again the two rows it changes, not the list
    await browser.evaluate(() => {
      const page = window as { longTasksMs?: number }
      page.longTasksMs = 0
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          page.longTasksMs = (page.longTasksMs ?? 0) + entry.duration
        }
      }).observe({ type: 'longtask' })
    })
    for (let index = 1; index <= ROOM_SWITCHES; index += 1) {
      await rows.nth(index).click()
      await expect(rows.nth(index)).toHaveAttribute('aria-current', 'page')
      await new Promise(resolve => setTimeout(resolve, 1000))
    }
    const perSwitchMs =
      (await browser.evaluate(
        () => (window as { longTasksMs?: number }).longTasksMs ?? 0
      )) / ROOM_SWITCHES

    console.log(
      `room switch, 300 rooms: ${perSwitchMs.toFixed(0)} ms of long tasks per switch`
    )
    recordPerf('room_switch_long_tasks', perSwitchMs, 'ms')
    if (!process.env.CI && hasCeilings)
      expect(perSwitchMs).toBeLessThan(LONG_TASKS_PER_SWITCH_MS)
  }
)

test(
  'a search in a 5 000-message room answers within its budget',
  { tags: ['perf'], timeout: 300_000 },
  async ({ app, browser, screen }) => {
    skipUnlessSeeded(await hasLargeAccount(), 'seed-large.mjs')
    await signIn({ app, browser, screen }, 'perf')
    await openRoom({ screen }, 'Perf 5000')
    await expect(screen.getByTestId('timeline')).toBeVisible({
      timeout: 60_000
    })
    const panel = screen.getByTestId('info-panel')
    // The search covers what the device has read (D21): ten pages back, as
    // a reader looking for last week's message would. Each page is timed: a
    // page deep in the history must cost about what the first one did (the
    // messages already there are not rendered again, docs/performance.md)
    const older = screen.getByRole('button', { name: 'Load earlier messages' })
    const pagesMs: number[] = []
    for (let page = 0; page < HISTORY_PAGES; page += 1) {
      const before = await screen.getByTestId('message').count()
      const pageStartedAt = Date.now()
      await older.click()
      await expect
        .poll(() => screen.getByTestId('message').count(), { timeout: 30_000 })
        .toBeGreaterThan(before)
      pagesMs.push(Date.now() - pageStartedAt)
    }
    console.log(
      `history pages: ${pagesMs.map(ms => String(ms)).join(' ')} ms (${String(await screen.getByTestId('message').count())} messages loaded)`
    )
    // The info panel takes the place of the conversation, read meanwhile
    await showRoomInfo({ screen })
    await expect(panel).toContainText('Perf 5000', { timeout: 60_000 })
    await panel.getByRole('button', { name: 'Search' }).first().click()
    await panel.getByTestId('room-search').fill('quarterly budget')

    const startedAt = Date.now()
    await panel.getByTestId('room-search').press('Enter')
    await expect(panel.getByTestId('search-results')).toContainText(
      'quarterly budget',
      { timeout: 30_000 }
    )
    const elapsed = Date.now() - startedAt

    console.log(`search in the 5 000-message room: ${String(elapsed)} ms`)
    recordPerf('history_page_max', Math.max(...pagesMs), 'ms')
    recordPerf('search_5000', elapsed, 'ms')
    if (hasCeilings) {
      expect(Math.max(...pagesMs)).toBeLessThan(HISTORY_PAGE_MS)
      expect(elapsed).toBeLessThan(SEARCH_MS)
    }
  }
)

test(
  'a new device reads a 5 000-message encrypted room within its budget',
  { tags: ['perf'], timeout: 300_000 },
  async ({ app, browser, screen }) => {
    const roomId = await findRoomId(ENCRYPTED_ROOM, 'perf').catch(() => null)
    skipUnlessSeeded(roomId !== null, 'seed-large-encrypted.mjs')
    // A device that has never seen the room: it unlocks itself with the key
    // ToM keeps (D14), then the keys of the messages come from the backup
    await signIn({ app, browser, screen }, 'perf')
    await expect(screen.getByTestId('room-row').first()).toBeVisible({
      timeout: 60_000
    })
    const startedAt = Date.now()
    await openRoom({ screen }, ENCRYPTED_ROOM)
    const messages = screen.getByTestId('message')
    const readable = messages.filter({ hasText: 'Encrypted message' })
    await expect(readable.first()).toBeVisible({ timeout: 120_000 })
    const firstDecryptedMs = Date.now() - startedAt
    // Everything the sync brought (20 messages), nothing left unreadable
    await expect
      .poll(() => readable.count(), { timeout: 120_000 })
      .toBeGreaterThanOrEqual(20)
    await expect(screen.getByTestId('undecryptable')).toHaveCount(0, {
      timeout: 60_000
    })
    const firstPageDecryptedMs = Date.now() - startedAt
    // A page of history: its messages are read too
    await screen.getByRole('button', { name: 'Load earlier messages' }).click()
    await expect
      .poll(() => readable.count(), { timeout: 60_000 })
      .toBeGreaterThanOrEqual(50)
    await expect(screen.getByTestId('undecryptable')).toHaveCount(0)
    const heapMb = await browser.evaluate(
      () =>
        ((performance as { memory?: { usedJSHeapSize: number } }).memory
          ?.usedJSHeapSize ?? -1) / 1_048_576
    )

    console.log(
      `encrypted room on a new device: first message read in ${String(firstDecryptedMs)} ms, the 20 of the sync in ${String(firstPageDecryptedMs)} ms, ${String(await readable.count())} readable after a page of history, heap ${heapMb.toFixed(0)} MB`
    )
    recordPerf('encrypted_first_read', firstDecryptedMs, 'ms')
    recordPerf('encrypted_first_page_read', firstPageDecryptedMs, 'ms')
    recordPerf('heap_encrypted', heapMb, 'MB')
    expect(heapMb).toBeGreaterThan(0)
    if (hasCeilings) {
      expect(firstDecryptedMs).toBeLessThan(FIRST_DECRYPTED_MS)
      expect(firstPageDecryptedMs).toBeLessThan(FIRST_PAGE_DECRYPTED_MS)
      expect(heapMb).toBeLessThan(HEAP_AFTER_ENCRYPTED_MB)
    }
  }
)

test(
  'a search of the list finds a channel the sync has not brought yet (D504)',
  { tags: ['perf'] },
  async ({ app, browser, screen }) => {
    skipUnlessSeeded(await hasLargeAccount(), 'seed-large.mjs')
    await signIn({ app, browser, screen }, 'perf')
    await expect(screen.getByTestId('room-row').first()).toBeVisible({
      timeout: 60_000
    })
    // The oldest channel: past the first 100 rooms, never scrolled to
    const oldest = screen
      .getByTestId('room-row')
      .filter({ hasText: 'Channel 001' })
    await screen.getByTestId('room-list-search').fill('Channel 001')
    await expect(oldest).toBeVisible({ timeout: 10_000 })
  }
)
