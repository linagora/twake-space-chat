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
  await browser.addInitScript('window.open = () => null')
  await signIn({ app, browser, screen }, 'stranded')

  const reset = screen.getByTestId('security-banner-reset')
  await expect(reset).toBeVisible({ timeout: 90_000 })
  await expect(screen.getByTestId('security-banner')).toContainText(
    'no recovery key and no key backup'
  )
  await reset.click()

  await expect(screen.getByTestId('identity-reset')).toBeVisible()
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
  await browser.evaluate(() => {
    const page = window as unknown as Popups
    page.opens = []
    page.allowsPopups = true
  })
  await screen
    .getByRole('dialog')
    .getByRole('button', { name: 'Reset' })
    .click()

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
  await browser.addInitScript(
    'Object.defineProperty(window, "SharedWorker", { value: undefined }); window.open = () => null'
  )
  await signIn({ app, browser, screen }, 'stranded')
  const bannerReset = screen.getByTestId('security-banner-reset')
  await expect(bannerReset).toBeVisible({ timeout: 90_000 })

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
  const mine = screen.getByTestId('device').filter({ hasText: 'This device' })
  await expect(mine).toContainText('Verified')
  await expect(mine).not.toContainText('Not verified')
})
