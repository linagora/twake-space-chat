import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { findRoomId } from './rooms'

/**
 * The room list of a large account is windowed by the browser (DECISION.md,
 * docs/performance.md): off-screen rows are not rendered
 * (`content-visibility: auto`), the last row is still reached by scrolling and
 * by keyboard focus, and its avatar loads once it is near. Account `perf` of
 * `scripts/seed-large.mjs`; skipped without it. Tag `perf`.
 */
let isSeeded = true

afterEach(async ({ browser }) => {
  if (isSeeded) await expectNoAxeViolations(browser)
})

test(
  'rows far from the view are skipped by the browser and shown once scrolled to',
  { tags: ['perf'] },
  async fixtures => {
    isSeeded =
      (await findRoomId('Perf space', 'perf').catch(() => null)) !== null
    test.skip(!isSeeded, 'run scripts/seed-large.mjs first')
    const { browser, screen } = fixtures
    await signIn(fixtures, 'perf')
    const rows = screen.getByTestId('room-row')
    await expect
      .poll(() => rows.count(), { timeout: 60_000 })
      .toBeGreaterThan(100)

    const state = await browser.evaluate(() => {
      const items = [
        ...document.querySelectorAll('[data-testid="room-row"]')
      ].map(row => row.closest('li'))
      const last = items[items.length - 1]
      return {
        mode: items[0] ? getComputedStyle(items[0]).contentVisibility : '',
        lastSkipped: last?.checkVisibility({ contentVisibilityAuto: true }),
        total: items.length
      }
    })
    expect(state.mode).toBe('auto')
    // The last row is far below the fold: the browser skips it
    expect(state.lastSkipped).toBe(false)

    // Scrolled to, it renders
    await browser.evaluate(() => {
      const list = document.querySelector('[data-testid="room-list"]')
      if (list) list.scrollTop = list.scrollHeight
    })
    await expect(rows.last()).toBeVisible()
    await expect
      .poll(() =>
        browser.evaluate(() => {
          const all = document.querySelectorAll('[data-testid="room-row"]')
          return all[all.length - 1]
            ?.closest('li')
            ?.checkVisibility({ contentVisibilityAuto: true })
        })
      )
      .toBe(true)
  }
)
