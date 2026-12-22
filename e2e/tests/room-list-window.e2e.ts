import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { findRoomId } from './rooms'

let isSeeded = true

afterEach(async ({ browser }) => {
  if (isSeeded) await expectNoAxeViolations(browser)
})

test(
  'the furthest room of a large list is reached by scrolling and by keyboard',
  { tags: ['perf'] },
  async ({ app, browser, screen }) => {
    isSeeded =
      (await findRoomId('Perf space', 'perf').catch(() => null)) !== null
    test.skip(!isSeeded, 'run scripts/seed-large.mjs first')
    await signIn({ app, browser, screen }, 'perf')
    const rows = screen.getByTestId('room-row')
    await expect
      .poll(() => rows.count(), { timeout: 60_000 })
      .toBeGreaterThan(100)
    const far = rows.filter({ hasText: 'Channel 001' })
    await expect(far).toHaveCount(1, { timeout: 60_000 })

    const isInView = async (row: typeof rows): Promise<boolean> => {
      const box = await row.boundingBox()
      const height = await browser.evaluate(() => window.innerHeight)
      return box !== null && box.y >= 0 && box.y + box.height <= height
    }

    await browser.evaluate(() => {
      const list = document.querySelector('[data-testid="room-list"]')
      if (list) list.scrollTop = list.scrollHeight
    })
    await expect.poll(() => isInView(far)).toBe(true)
    await expect(far.getByTestId('room-name')).toHaveText('Channel 001')

    await browser.evaluate(() => {
      const list = document.querySelector('[data-testid="room-list"]')
      if (list) list.scrollTop = 0
    })
    await expect.poll(() => isInView(rows.first())).toBe(true)

    await far.focus()
    await expect.poll(() => isInView(far)).toBe(true)
  }
)
