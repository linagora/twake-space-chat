import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { findRoomId } from './rooms'

/**
 * The room list of a large account (D533): however many rooms it holds, the
 * furthest one is reached by scrolling and by keyboard focus, and it is drawn
 * with its name once there. How the browser gets there (skipping far rows
 * with `content-visibility`) is not the need. Account `perf` of
 * `scripts/seed-large.mjs`; skipped without it. Tag `perf`.
 */
let isSeeded = true

afterEach(async ({ browser }) => {
  if (isSeeded) await expectNoAxeViolations(browser)
})

test(
  'the furthest room of a large list is reached by scrolling and by keyboard',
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
    // The oldest channel of the space: the furthest row of the list
    const far = rows.filter({ hasText: 'Channel 001' })
    await expect(far).toHaveCount(1, { timeout: 60_000 })

    // Where a row stands, against the window
    const isInView = async (row: typeof rows): Promise<boolean> => {
      const box = await row.boundingBox()
      const height = await browser.evaluate(() => window.innerHeight)
      return box !== null && box.y >= 0 && box.y + box.height <= height
    }

    // Scrolled to the end, the last row is on screen with its name
    await browser.evaluate(() => {
      const list = document.querySelector('[data-testid="room-list"]')
      if (list) list.scrollTop = list.scrollHeight
    })
    await expect.poll(() => isInView(far)).toBe(true)
    await expect(far.getByTestId('room-name')).toHaveText('Channel 001')

    // Back at the top, the first row is there again
    await browser.evaluate(() => {
      const list = document.querySelector('[data-testid="room-list"]')
      if (list) list.scrollTop = 0
    })
    await expect.poll(() => isInView(rows.first())).toBe(true)

    // The keyboard reaches the last row without a scroll of ours
    await far.focus()
    await expect.poll(() => isInView(far)).toBe(true)
  }
)
