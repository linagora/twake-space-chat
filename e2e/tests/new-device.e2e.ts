// A new sign-in of alice is announced on her open browser (D14): the
// recovery key makes every device look verified, so only the list tells.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

const HOMESERVER = 'http://127.0.0.1:8008'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a new device of alice is announced, and « Yes » dismisses it', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  // This browser noted the devices that exist: nothing is announced
  const isSeeded = async (): Promise<boolean> =>
    browser.evaluate(() =>
      Object.keys(localStorage).some(key =>
        key.startsWith('twake-chat.seenDevices:')
      )
    )
  for (let tries = 0; tries < 30 && !(await isSeeded()); tries += 1) {
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  await expect(screen.getByTestId('new-device-notice')).toHaveCount(0)

  // Another client signs in as alice, with a device of its own
  const response = await fetch(`${HOMESERVER}/_matrix/client/v3/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user: 'alice' },
      password: 'password',
      initial_device_display_name: 'Stolen laptop'
    })
  })
  expect(response.ok).toBe(true)

  await expect(screen.getByTestId('new-device-notice')).toContainText(
    'Stolen laptop',
    { timeout: 60_000 }
  )
  await screen.getByTestId('new-device-yes').click()
  await expect(screen.getByTestId('new-device-notice')).toHaveCount(0)
})
