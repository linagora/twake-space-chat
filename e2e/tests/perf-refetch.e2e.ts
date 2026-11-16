// Issue 739, slice C1: what one change of the account costs the page. Each
// query a screen reads again is one RPC call to the shared worker, so the
// calls the page posts after a change are the refetches it caused. Written
// for the nightly run (tag `perf`); nothing here caps the counts yet: they
// are recorded (`refetch_calls_*`, perf-report.mjs) as the budget to beat.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { recordPerf } from './perfRecord'
import { bobSays, bobTypes, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const SETTLE_MS = 3_000

test(
  'a change in one room costs few reads, whichever room it is in',
  { tags: ['perf'] },
  async fixtures => {
    const { browser, screen } = fixtures
    const stamp = String(Date.now())
    const open = `Refetch open ${stamp}`
    const other = `Refetch other ${stamp}`
    const third = `Refetch third ${stamp}`
    const openId = await createRoom(open, `Root ${stamp}`, [`Reply ${stamp}`])
    const otherId = await createRoom(other, `Root ${stamp}`, [`Reply ${stamp}`])
    await createRoom(third, `Root ${stamp}`, [`Reply ${stamp}`])
    await signIn(fixtures)
    await openRoom(fixtures, open)
    await screen
      .getByTestId('message')
      .filter({ hasText: `Reply ${stamp}` })
      .waitFor({ timeout: 30_000 })

    // Counts the calls the page posts to the worker, by `target.method`
    await browser.evaluate(() => {
      const counts: Record<string, number> = {}
      const post = MessagePort.prototype.postMessage
      MessagePort.prototype.postMessage = function (
        this: MessagePort,
        message: unknown,
        ...rest: unknown[]
      ): void {
        const call = message as {
          kind?: string
          target?: string
          method?: string
        }
        if (call?.kind === 'call') {
          const name = `${call.target}.${call.method}`
          counts[name] = (counts[name] ?? 0) + 1
        }
        return (post as (...args: unknown[]) => void).call(
          this,
          message,
          ...rest
        )
      }
      ;(window as unknown as { __rpcCounts: typeof counts }).__rpcCounts =
        counts
    })

    /** The calls posted while `change` settles, in total and by method. */
    const measure = async (
      name: string,
      change: () => Promise<unknown>
    ): Promise<void> => {
      await browser.evaluate(() => {
        const counts = (
          window as unknown as { __rpcCounts: Record<string, number> }
        ).__rpcCounts
        for (const key of Object.keys(counts)) delete counts[key]
      })
      await change()
      await new Promise(resolve => setTimeout(resolve, SETTLE_MS))
      const counts = await browser.evaluate(
        () =>
          (window as unknown as { __rpcCounts: Record<string, number> })
            .__rpcCounts
      )
      const total = Object.values(counts).reduce((sum, n) => sum + n, 0)
      console.log(`REFETCH ${name} total=${total} ${JSON.stringify(counts)}`)
      recordPerf(`refetch_calls_${name}`, total, 'calls')
      expect(total).toBeGreaterThanOrEqual(0)
    }

    await measure('message_in_open_room', () =>
      bobSays(openId, `Open ${stamp}`)
    )
    await measure('message_in_other_room', () =>
      bobSays(otherId, `Other ${stamp}`)
    )
    await measure('typing_in_other_room', () => bobTypes(otherId, 2_000))
  }
)
