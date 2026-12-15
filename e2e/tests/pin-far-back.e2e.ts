// A pinned message far back in the history shows after one click, by a jump
// to it (`/context`), never by paging the latest messages back to it; « Jump
// to latest » brings the latest back (Clément, 2026-11-06).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoomWithPinFarBack } from './rooms'

/** More than the 10 pages of 30 the app read back to a link before. */
const FILLERS = 400

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test(
  'a pin far back shows after one click, and the latest come back after it',
  { timeout: 180_000 },
  async ({ app, browser, screen }) => {
    const stamp = String(Date.now())
    const name = `Pin far back ${stamp}`
    const pinText = `the decision ${stamp}`
    await createRoomWithPinFarBack(name, pinText, FILLERS)
    await signIn({ app, browser, screen })
    await openRoom({ screen }, name)
    const latest = screen
      .getByTestId('message')
      .filter({ hasText: `filler ${String(FILLERS - 1)}` })
    await expect(latest).toBeVisible({ timeout: 30_000 })

    await screen.getByTestId('pinned-banner').click()

    const pinned = screen.getByTestId('message').filter({ hasText: pinText })
    await expect(pinned).toBeVisible({ timeout: 10_000 })
    await expect(pinned).toHaveAttribute('data-highlighted', 'true')
    // Far back: the latest are below, a button away
    await expect(latest).toHaveCount(0)
    await screen.getByRole('button', { name: 'Jump to latest' }).click()
    await expect(latest).toBeVisible({ timeout: 10_000 })
    await expect(
      screen.getByRole('button', { name: 'Jump to latest' })
    ).toHaveCount(0)
  }
)
