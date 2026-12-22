import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { newAliceDevice } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a device named « NSE » is a notification service: folded away, never to verify', async ({
  app,
  browser,
  screen
}) => {
  const deviceId = await newAliceDevice('NSE')
  await newAliceDevice()
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-security').click()

  const list = screen.getByTestId('device-list')
  await expect(list).toContainText('E2E phone', { timeout: 30_000 })
  await expect(list).not.toContainText(deviceId)

  const group = screen.getByRole('button', { name: /Notification services/ })
  await expect(group).toHaveAttribute('aria-expanded', 'false')
  await group.click()
  await expect(group).toHaveAttribute('aria-expanded', 'true')
  await expect(
    screen.getByText(
      "Background services of your phone's notifications. They cannot be verified."
    )
  ).toBeVisible()

  const row = screen
    .getByTestId('notification-device-list')
    .getByTestId('device')
    .filter({ hasText: deviceId })
  await expect(row).toBeVisible()
  await expect(row.getByTestId('device-rename')).toBeVisible()
  await expect(row.getByTestId('device-sign-out')).toBeVisible()
  await expect(row.getByTestId('device-verify')).toHaveCount(0)
})
