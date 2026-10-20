import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

interface Opens {
  opens: { url: string; allowed: boolean }[]
}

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

test('the popup of the SSO of a reset opens from the click, before the reset waits', async fixtures => {
  const { screen, browser } = fixtures
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [fileURLToPath(new URL('stranded-identity.mjs', import.meta.url))],
    { env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' } }
  )
  expect(stdout).toContain('READY')
  // Every popup asked is noted, with whether the browser would still allow
  // it (a click a moment ago), then refused
  await browser.addInitScript(`
    window.opens = []
    window.open = url => {
      window.opens.push({ url, allowed: navigator.userActivation.isActive })
      return null
    }
  `)
  await signIn(fixtures, 'stranded')
  const bannerReset = screen.getByTestId('security-banner-reset')
  await expect(bannerReset).toBeVisible({ timeout: 90_000 })
  await bannerReset.click()
  await screen.getByTestId('identity-reset').click()
  // Only the popups of the reset: the sign-in asked its own, with no click
  await browser.evaluate(() => {
    ;(window as unknown as Opens).opens = []
  })
  await screen
    .getByRole('dialog')
    .getByRole('button', { name: 'Reset' })
    .click()

  const opens = await browser.evaluate(() => (window as unknown as Opens).opens)
  expect(opens[0]).toEqual({ url: '', allowed: true })
})
