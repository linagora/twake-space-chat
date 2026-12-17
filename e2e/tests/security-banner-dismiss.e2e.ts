import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the warning of an unverified device is closed, stays closed after a reload, and Settings › Security verifies the device', async ({
  app,
  browser,
  screen
}) => {
  await browser.route('**/_twake/recoveryWords**', route =>
    route.fulfill({ status: 500, body: '' })
  )
  await signIn({ app, browser, screen })

  const banner = screen.getByTestId('security-banner')
  await expect(banner).toBeVisible({ timeout: 90_000 })
  await banner.getByRole('button', { name: 'Dismiss' }).click()
  await expect(banner).toHaveCount(0)

  await browser.reload()
  await expect(screen.getByTestId('room-list')).toBeVisible({
    timeout: 120_000
  })
  await new Promise(resolve => setTimeout(resolve, 5_000))
  await expect(screen.getByTestId('security-banner')).toHaveCount(0)

  await browser.goto('/settings/security')
  await screen.getByRole('button', { name: 'Verify this device' }).click()
  await expect(screen.getByTestId('verify-device-dialog')).toBeVisible()
  await expect(screen.getByTestId('recovery-key')).toBeVisible()
})
