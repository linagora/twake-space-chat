import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the first room opened from the home keeps the room list in place', async ({
  app,
  browser,
  screen
}) => {
  const name = `Kept ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn({ app, browser, screen })
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await browser.evaluate(() => {
    document
      .querySelector('[data-testid="room-list"]')
      ?.setAttribute('data-e2e-first', '')
  })

  await row.click()

  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })
  expect(
    await browser.evaluate(
      () => document.querySelectorAll('[data-e2e-first]').length
    )
  ).toBe(1)
})
