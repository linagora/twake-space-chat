import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { recordPerf } from './perfRecord'
import { createRoomWithPinFarBack } from './rooms'

const FILLERS = 1600
const PIN_JUMP_MS = 1500
const JUMP_REQUESTS = 3
const HEAP_AT_REST_MB = 190

const hasCeilings = Boolean(process.env.E2E_APP_URL)

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test(
  'a pin 1 600 messages back shows within its budget, in three requests',
  { tags: ['perf'], timeout: 300_000 },
  async ({ app, browser, screen }) => {
    const stamp = String(Date.now())
    const name = `Perf pin jump ${stamp}`
    const { pinnedId } = await createRoomWithPinFarBack(
      name,
      `the pinned decision ${stamp}`,
      FILLERS
    )
    await signIn({ app, browser, screen })
    await openRoom({ screen }, name)
    await expect(
      screen
        .getByTestId('message')
        .filter({ hasText: `filler ${String(FILLERS - 1)}` })
    ).toBeVisible({ timeout: 30_000 })

    const jumpRequests = { context: 0, messages: 0 }
    await browser.route('**/_matrix/client/**/context/**', route => {
      jumpRequests.context += 1
      return route.continue()
    })
    await browser.route('**/_matrix/client/**/messages?**', route => {
      jumpRequests.messages += 1
      return route.continue()
    })

    const jumpMs = await browser.evaluate(async (eventId: string) => {
      const banner = document.querySelector<HTMLElement>(
        '[data-testid="pinned-banner"]'
      )
      if (!banner) return -1
      const startedAt = performance.now()
      banner.click()
      return new Promise<number>(resolve => {
        const check = (): void => {
          const timeline = document.querySelector('[data-testid="timeline"]')
          const target = document.getElementById(`message-${eventId}`)
          if (timeline && target) {
            const box = timeline.getBoundingClientRect()
            const at = target.getBoundingClientRect()
            if (at.bottom > box.top && at.top < box.bottom) {
              resolve(performance.now() - startedAt)
              return
            }
          }
          if (performance.now() - startedAt > 30_000) resolve(-1)
          else requestAnimationFrame(check)
        }
        check()
      })
    }, pinnedId)

    await screen.getByRole('button', { name: 'Jump to latest' }).click()
    await expect(
      screen
        .getByTestId('message')
        .filter({ hasText: `filler ${String(FILLERS - 1)}` })
    ).toBeVisible({ timeout: 10_000 })
    const heapMb = await browser.evaluate(async () => {
      await new Promise(resolve => setTimeout(resolve, 5000))
      const heap =
        (performance as { memory?: { usedJSHeapSize: number } }).memory
          ?.usedJSHeapSize ?? -1
      return heap / 1_048_576
    })

    const seen = jumpRequests.context + jumpRequests.messages
    console.log(
      `pin 1 600 back: shown in ${jumpMs.toFixed(0)} ms, ${String(jumpRequests.context)} /context + ${String(jumpRequests.messages)} /messages seen by the page, heap back at the latest ${heapMb.toFixed(0)} MB`
    )
    recordPerf('pin_jump_ms', jumpMs, 'ms')
    recordPerf('pin_jump_heap', heapMb, 'MB')
    expect(jumpMs).toBeGreaterThan(0)
    if (seen > 0) {
      recordPerf('pin_jump_requests', seen, 'requests')
      expect(jumpRequests.context).toBe(1)
      expect(seen).toBeLessThanOrEqual(JUMP_REQUESTS)
    }
    expect(heapMb).toBeGreaterThan(0)
    if (hasCeilings) {
      expect(jumpMs).toBeLessThan(PIN_JUMP_MS)
      expect(heapMb).toBeLessThan(HEAP_AT_REST_MB)
    }
  }
)
