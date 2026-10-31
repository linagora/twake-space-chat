import { appendFileSync, mkdirSync } from 'node:fs'

import type { Fixtures } from './flows'

/**
 * Where the measures of a perf run go, one `{name, value, unit}` per line.
 * `scripts/run.sh` sets PERF_RECORD for its perf pass only (alone on the
 * machine, one worker): a measure taken beside other tests means nothing.
 * `scripts/perf-report.mjs` reads the file (docs/performance.md).
 */
const FILE = new URL('../.e2e/perf/current.jsonl', import.meta.url)

export function recordPerf(name: string, value: number, unit: string): void {
  if (!process.env.PERF_RECORD) return
  mkdirSync(new URL('.', FILE), { recursive: true })
  appendFileSync(
    FILE,
    `${JSON.stringify({ name, value: Math.round(value * 10) / 10, unit })}\n`
  )
}

/**
 * Clicks the row named `name` inside the page and returns the ms until a new
 * message is drawn (rAF), and the long tasks (> 50 ms) of the second after:
 * the page's own time, not the round trips of the driver. The row is found by
 * its leaf text and scrolled to: content-visibility empties innerText.
 */
export async function openRoomInPage(
  { browser }: Pick<Fixtures, 'browser'>,
  name: string
): Promise<{ firstMessageMs: number; longTasksMs: number }> {
  return browser.evaluate(async (name: string) => {
    let longTasksMs = 0
    const observer = new PerformanceObserver(list => {
      for (const entry of list.getEntries()) longTasksMs += entry.duration
    })
    observer.observe({ type: 'longtask' })
    const row = [...document.querySelectorAll('[data-testid="room-row"]')].find(
      candidate =>
        [...candidate.querySelectorAll('*')].some(
          leaf =>
            leaf.childElementCount === 0 && leaf.textContent?.trim() === name
        )
    )
    if (!row) return { firstMessageMs: -1, longTasksMs: 0 }
    row.scrollIntoView({ block: 'center' })
    const old = new WeakSet(
      document.querySelectorAll('[data-testid="message"]')
    )
    const startedAt = performance.now()
    ;((row.querySelector('a,button') ?? row) as HTMLElement).click()
    const firstMessageMs = await new Promise<number>(resolve => {
      const tick = (): void => {
        const isFresh = [
          ...document.querySelectorAll('[data-testid="message"]')
        ].some(message => !old.has(message))
        const elapsed = performance.now() - startedAt
        if (isFresh || elapsed > 10_000) resolve(elapsed)
        else requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    await new Promise(resolve => setTimeout(resolve, 1000))
    observer.disconnect()
    return { firstMessageMs, longTasksMs }
  }, name)
}

/** Heap (MB, Chrome only) and the JavaScript downloaded (kB, encoded). */
export async function pageWeight({
  browser
}: Pick<Fixtures, 'browser'>): Promise<{ heapMb: number; jsKb: number }> {
  return browser.evaluate(() => ({
    heapMb:
      ((performance as { memory?: { usedJSHeapSize: number } }).memory
        ?.usedJSHeapSize ?? -1) / 1_048_576,
    jsKb:
      performance
        .getEntriesByType('resource')
        .filter(entry => /\.js$/.test(entry.name))
        .reduce(
          (sum, entry) =>
            sum + (entry as PerformanceResourceTiming).encodedBodySize,
          0
        ) / 1024
  }))
}
