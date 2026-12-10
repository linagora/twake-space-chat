import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { recordPerf } from './perfRecord'
import { createRoomWithOldMessage } from './rooms'

/**
 * « Jump to the beginning » then « Jump to latest », three round trips
 * (issue #1357: 8.4 s a trip, the DOM and the listeners growing). Per trip
 * the page keeps the time, the most messages mounted at once, the DOM nodes
 * and the live listeners; the heap is read at the end after a rest. Nothing
 * may grow from one trip to the next. Run with
 * `npx e2e run perf-jump-beginning` (tag `perf`).
 *
 * ponytail: the runner has no CDP: listeners are counted by wrapping
 * addEventListener / removeEventListener from the start of the page, the
 * heap is the one of `performance.memory` after a rest (no forced GC).
 */
const FILLERS = 300
const TRIPS = 3
/** Mounted messages: one page of 50 and the view around the first message. */
const MAX_MOUNTED = 120
/** Growth allowed between the first trip and the last. */
const GROWTH = 1.1
const HEAP_AT_REST_MB = 190

const hasCeilings = Boolean(process.env.E2E_APP_URL)

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test(
  'three jumps to the beginning and back leave no growth of the DOM, the listeners or the heap',
  { tags: ['perf'], timeout: 300_000 },
  async fixtures => {
    const { browser, screen } = fixtures
    const stamp = String(Date.now())
    const name = `Perf jump beginning ${stamp}`
    await createRoomWithOldMessage(name, `first ${stamp}`, FILLERS)
    await browser.addInitScript(`
      window.__listeners = 0
      const add = EventTarget.prototype.addEventListener
      const remove = EventTarget.prototype.removeEventListener
      EventTarget.prototype.addEventListener = function (...a) { window.__listeners++; return add.apply(this, a) }
      EventTarget.prototype.removeEventListener = function (...a) { window.__listeners--; return remove.apply(this, a) }
    `)
    await signIn(fixtures)
    await openRoom(fixtures, name)
    await expect(
      screen
        .getByTestId('message')
        .filter({ hasText: `filler ${String(FILLERS - 1)}` })
    ).toBeVisible({ timeout: 60_000 })

    const trips: { ms: number; nodes: number; listeners: number }[] = []
    let mostMounted = 0
    for (let trip = 0; trip < TRIPS; trip++) {
      // The most messages mounted at once, watched from the page
      await browser.evaluate(() => {
        const w = window as unknown as { __peak: number }
        w.__peak = 0
        const watch = (): void => {
          w.__peak = Math.max(
            w.__peak,
            document.querySelectorAll('[data-testid="message"]').length
          )
          requestAnimationFrame(watch)
        }
        watch()
      })
      const startedAt = Date.now()
      await screen.getByTestId('header-more').click()
      await screen.getByTestId('menu-jump-to-start').click()
      await expect(
        screen.getByTestId('message').filter({ hasText: `first ${stamp}` })
      ).toBeVisible({ timeout: 60_000 })
      await screen.getByRole('button', { name: 'Jump to latest' }).click()
      await expect(
        screen
          .getByTestId('message')
          .filter({ hasText: `filler ${String(FILLERS - 1)}` })
      ).toBeVisible({ timeout: 60_000 })
      const ms = Date.now() - startedAt
      const seen = await browser.evaluate(() => {
        const w = window as unknown as { __peak: number; __listeners: number }
        return {
          peak: w.__peak,
          nodes: document.querySelectorAll('*').length,
          listeners: w.__listeners
        }
      })
      mostMounted = Math.max(mostMounted, seen.peak)
      trips.push({ ms, nodes: seen.nodes, listeners: seen.listeners })
    }

    const heapMb = await browser.evaluate(async () => {
      await new Promise(resolve => setTimeout(resolve, 5000))
      const heap =
        (performance as { memory?: { usedJSHeapSize: number } }).memory
          ?.usedJSHeapSize ?? -1
      return heap / 1_048_576
    })

    const first = trips[0]
    const last = trips[TRIPS - 1]
    if (!first || !last) throw new Error('no trip measured')
    console.log(
      `jump to the beginning and back x${String(TRIPS)}: ${trips.map(t => `${String(t.ms)} ms / ${String(t.nodes)} nodes / ${String(t.listeners)} listeners`).join(' | ')}; most mounted ${String(mostMounted)}; heap ${heapMb.toFixed(0)} MB`
    )
    recordPerf('jump_beginning_ms', last.ms, 'ms')
    recordPerf('jump_beginning_nodes', last.nodes, 'nodes')
    recordPerf('jump_beginning_listeners', last.listeners, 'listeners')
    recordPerf('jump_beginning_mounted', mostMounted, 'messages')
    recordPerf('jump_beginning_heap', heapMb, 'MB')
    expect(mostMounted).toBeLessThanOrEqual(MAX_MOUNTED)
    expect(last.nodes).toBeLessThanOrEqual(first.nodes * GROWTH)
    expect(last.listeners).toBeLessThanOrEqual(first.listeners * GROWTH)
    expect(heapMb).toBeGreaterThan(0)
    if (hasCeilings) expect(heapMb).toBeLessThan(HEAP_AT_REST_MB)
  }
)
