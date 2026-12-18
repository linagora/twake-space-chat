import { appendFileSync, mkdirSync } from 'node:fs'

import type { Fixtures } from './flows'

const FILE = new URL('../.e2e/perf/current.jsonl', import.meta.url)

export function recordPerf(name: string, value: number, unit: string): void {
  if (!process.env.PERF_RECORD) return
  mkdirSync(new URL('.', FILE), { recursive: true })
  appendFileSync(
    FILE,
    `${JSON.stringify({ name, value: Math.round(value * 10) / 10, unit })}\n`
  )
}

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

const median = (xs: number[]): number =>
  [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? -1

export async function openRoomMedian(
  fixtures: Pick<Fixtures, 'browser'>,
  name: string,
  other = 'Channel 290'
): Promise<{ firstMessageMs: number; longTasksMs: number }> {
  const runs = []
  for (let run = 0; run < 3; run += 1) {
    if (run > 0) await openRoomInPage(fixtures, other)
    runs.push(await openRoomInPage(fixtures, name))
  }
  return {
    firstMessageMs: median(runs.map(r => r.firstMessageMs)),
    longTasksMs: median(runs.map(r => r.longTasksMs))
  }
}
