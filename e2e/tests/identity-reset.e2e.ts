import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

interface Popups {
  allowsPopups: boolean
  opens: { url: string; allowed: boolean; location: { href: string } }[]
}

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a device that nothing can unlock is led to the reset of the identity', async ({
  app,
  browser,
  screen
}) => {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [fileURLToPath(new URL('stranded-identity.mjs', import.meta.url))],
    { env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' } }
  )
  expect(stdout).toContain('READY')
  // As a browser does, the popup of the SSO opened by no click is blocked:
  // the device cannot rebuild the identity by itself at sign-in
  await browser.addInitScript('window.open = () => null')
  await signIn({ app, browser, screen }, 'stranded')

  // No « create it from another client » that no client can do
  const reset = screen.getByTestId('security-banner-reset')
  await expect(reset).toBeVisible({ timeout: 90_000 })
  await expect(screen.getByTestId('security-banner')).toContainText(
    'no recovery key and no key backup'
  )
  await reset.click()

  await expect(screen.getByTestId('identity-reset')).toBeVisible()
  // A text button, not an outlined pill (Clément, 2026-10-23)
  await expect(browser).toHaveClass(
    screen.getByTestId('identity-reset'),
    /MuiButton-text/
  )
})

test('the popup of the SSO of a reset opens from the click, before the reset waits', async ({
  app,
  browser,
  screen
}) => {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [fileURLToPath(new URL('stranded-identity.mjs', import.meta.url))],
    { env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' } }
  )
  expect(stdout).toContain('READY')
  // Every popup asked is noted, with whether the browser would still allow
  // it (a click a moment ago). Refused while signing in, as a browser does
  // with no click; a stand-in window once the reset is confirmed
  await browser.addInitScript(`
    window.opens = []
    window.allowsPopups = false
    window.open = url => {
      const popup = {
        url,
        allowed: navigator.userActivation.isActive,
        closed: false,
        location: { href: url },
        close() { this.closed = true }
      }
      window.opens.push(popup)
      return window.allowsPopups ? popup : null
    }
  `)
  await signIn({ app, browser, screen }, 'stranded')
  const bannerReset = screen.getByTestId('security-banner-reset')
  await expect(bannerReset).toBeVisible({ timeout: 90_000 })
  await bannerReset.click()
  await screen.getByTestId('identity-reset').click()
  // Only the popups of the reset: the sign-in asked its own, with no click
  await browser.evaluate(() => {
    const page = window as unknown as Popups
    page.opens = []
    page.allowsPopups = true
  })
  await screen
    .getByRole('dialog')
    .getByRole('button', { name: 'Reset' })
    .click()

  // Opened by the click itself, blank; the SSO page of Synapse loads in it
  // when the server asks, after the waits of the reset
  const opens = (): Promise<
    { url: string; allowed: boolean; href: string }[]
  > =>
    browser.evaluate(() =>
      (window as unknown as Popups).opens.map(popup => ({
        url: popup.url,
        allowed: popup.allowed,
        href: popup.location.href
      }))
    )
  await expect
    .poll(async () => (await opens())[0]?.href ?? '', { timeout: 30_000 })
    .toContain('/auth/m.login.sso/fallback/web')
  expect(await opens()).toMatchObject([{ url: '', allowed: true }])
})

test('after the reset, the next device unlocks with the key ToM keeps', async ({
  app,
  browser,
  screen
}) => {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [fileURLToPath(new URL('stranded-identity.mjs', import.meta.url))],
    { env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' } }
  )
  expect(stdout).toContain('READY')
  // The client runs in the page: the route below never reaches the requests
  // of the shared worker. No popup at sign-in, as a browser does with no
  // click: the device stays stranded until the reset
  await browser.addInitScript(
    'Object.defineProperty(window, "SharedWorker", { value: undefined }); window.open = () => null'
  )
  await signIn({ app, browser, screen }, 'stranded')
  const bannerReset = screen.getByTestId('security-banner-reset')
  await expect(bannerReset).toBeVisible({ timeout: 90_000 })

  // The proof of identity the server asks for the new keys, given here by
  // the password of the user in place of the SSO popup, after the seconds a
  // user takes. Meanwhile another device of theirs signs in (a phone): the
  // sync brings the identity the server still publishes, the old one (D282)
  await browser.route(/\/keys\/device_signing\/upload$/, async route => {
    const { url, headers, postData } = route.request
    const send = (path: string, body: object): Promise<Response> =>
      fetch(new URL(path, url), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: headers.authorization ?? ''
        },
        body: JSON.stringify(body)
      })
    const keys = JSON.parse(postData ?? '{}') as object
    let response = await send(url, keys)
    if (response.status === 401) {
      const { session } = (await response.json()) as { session: string }
      const phone = (await (
        await send('/_matrix/client/v3/login', {
          type: 'm.login.password',
          identifier: { type: 'm.id.user', user: 'stranded' },
          password: 'password',
          initial_device_display_name: 'Phone'
        })
      ).json()) as { access_token: string }
      await new Promise(resolve => setTimeout(resolve, 3000))
      // Gone again: the devices of the account would pile up run after run
      await fetch(new URL('/_matrix/client/v3/logout', url), {
        method: 'POST',
        headers: { authorization: `Bearer ${phone.access_token}` }
      })
      response = await send(url, {
        ...keys,
        auth: {
          type: 'm.login.password',
          identifier: { type: 'm.id.user', user: 'stranded' },
          password: 'password',
          session
        }
      })
    }
    await route.fulfill({
      status: response.status,
      headers: { 'access-control-allow-origin': '*' },
      body: await response.text()
    })
  })
  await bannerReset.click()
  await screen.getByTestId('identity-reset').click()
  await screen
    .getByRole('dialog')
    .getByRole('button', { name: 'Reset' })
    .click()
  await expect(screen.getByTestId('settings-security')).toContainText(
    'Your identity was reset. The new recovery key is kept by your Twake account.',
    { timeout: 60_000 }
  )

  // Signed out and in, as on the cluster: a new device, unlocked by the key
  // ToM keeps, which opens the secret storage the reset built. The server
  // is asked for no proof: it would mean a new identity, not the unlock
  await browser.unroute(/\/keys\/device_signing\/upload$/)
  await screen.getByTestId('app-bar-account').click()
  await screen.getByTestId('account-sign-out').click()
  await expect(screen.getByTestId('sign-in')).toBeVisible({ timeout: 30_000 })
  await signIn({ app, browser, screen }, 'stranded')
  await expect(screen.getByTestId('device-unlocked')).toBeVisible({
    timeout: 90_000
  })
  await expect(screen.getByTestId('security-banner')).toHaveCount(0)
})

test('a reset that is not confirmed leaves the devices verified (#687)', async ({
  app,
  browser,
  screen
}) => {
  // No popup: the proof of identity fails, after the crypto made the keys
  await browser.addInitScript('window.open = () => null')
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('device-unlocked')).toBeAttached({
    timeout: 90_000
  })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-security').click()
  await screen.getByTestId('identity-reset').click()
  await screen
    .getByRole('dialog')
    .getByRole('button', { name: 'Reset' })
    .click()
  await expect(screen.getByTestId('settings-security')).toContainText(
    'Your identity was not confirmed',
    { timeout: 60_000 }
  )
  await expect(screen.getByTestId('security-banner')).toHaveCount(0)
  // This device: the account holds the old devices of earlier runs
  const mine = screen.getByTestId('device').filter({ hasText: 'This device' })
  await expect(mine).toContainText('Verified')
  await expect(mine).not.toContainText('Not verified')
})
