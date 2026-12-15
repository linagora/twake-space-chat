// Need of 2026-12-04 (a tester of chat-ng): « the banner is annoying me, dont
// have an option to turn it off ». The warning of a device that is not
// verified can be closed and stays closed on this device; Settings › Security
// still leads to the verification, where the device can be verified: it has a
// key backup or secret storage. `stranded` (tests/stranded-identity.mjs) has
// neither, so Settings offers it nothing: alice is used, whose device stays
// unverified when ToM keeps no key for it, as in chat.e2e.ts (a new device
// that asks every other device).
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
  // ToM keeps no key for this device: it stays unverified, on an account
  // that has secret storage
  await browser.route('**/_twake/recoveryWords**', route =>
    route.fulfill({ status: 500, body: '' })
  )
  await signIn({ app, browser, screen })

  const banner = screen.getByTestId('security-banner')
  await expect(banner).toBeVisible({ timeout: 90_000 })
  await banner.getByRole('button', { name: 'Dismiss' }).click()
  await expect(banner).toHaveCount(0)

  // Closed for this account on this device: a reload does not bring it back
  await browser.reload()
  await expect(screen.getByTestId('room-list')).toBeVisible({
    timeout: 120_000
  })
  // Let the state of the device be read: the banner would show by then
  await new Promise(resolve => setTimeout(resolve, 5_000))
  await expect(screen.getByTestId('security-banner')).toHaveCount(0)

  // The banner was the way to the verification: Settings has it too
  await browser.goto('/settings/security')
  await screen.getByRole('button', { name: 'Verify this device' }).click()
  await expect(screen.getByTestId('verify-device-dialog')).toBeVisible()
  await expect(screen.getByTestId('recovery-key')).toBeVisible()
})
