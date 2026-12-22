import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoomWithPinFarBack } from './rooms'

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
    await expect(latest).toHaveCount(0)
    await screen.getByRole('button', { name: 'Jump to latest' }).click()
    await expect(latest).toBeVisible({ timeout: 10_000 })
    await expect(
      screen.getByRole('button', { name: 'Jump to latest' })
    ).toHaveCount(0)
  }
)
