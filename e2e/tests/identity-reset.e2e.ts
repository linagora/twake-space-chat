import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a device that nothing can unlock is led to the reset of the identity', async fixtures => {
  const { screen, browser } = fixtures
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [fileURLToPath(new URL('stranded-identity.mjs', import.meta.url))],
    { env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' } }
  )
  expect(stdout).toContain('READY')
  // As a browser does, the popup of the SSO opened by no click is blocked:
  // the device cannot rebuild the identity by itself at sign-in
  await browser.addInitScript('window.open = () => null')
  await signIn(fixtures, 'stranded')

  // No « create it from another client » that no client can do
  const reset = screen.getByTestId('security-banner-reset')
  await expect(reset).toBeVisible({ timeout: 90_000 })
  await expect(screen.getByTestId('security-banner')).toContainText(
    'no recovery key and no key backup'
  )
  await reset.click()

  await expect(screen.getByTestId('identity-reset')).toBeVisible()
})
