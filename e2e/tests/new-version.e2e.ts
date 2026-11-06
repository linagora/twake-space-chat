// A tab opened before a deployment runs the old build and just looks buggy (a
// thread message that never left, fixed by a hard refresh): once the server
// serves another build, the tab offers a reload
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a tab older than the build served offers a reload, which reloads it', async fixtures => {
  const { browser, screen } = fixtures
  // The server now serves another build than the one of this tab
  await browser.route('**/version.json', route =>
    route.fulfill({ status: 200, json: { build: 'other-build' } })
  )
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  // The page just loaded: it does not ask at once
  await expect(screen.getByTestId('new-version-dialog')).toHaveCount(0)

  // What a lazy chunk that is gone asks for; a focus on a headless window is
  // not reliable
  await browser.evaluate(() => {
    window.dispatchEvent(new Event('twake-chat:check-version'))
  })
  await expect(screen.getByTestId('new-version-dialog')).toBeVisible({
    timeout: 15_000
  })

  // A mark on the page that only a reload takes away
  await browser.evaluate(() => {
    Object.assign(window, { beforeReload: true })
  })
  await screen.getByTestId('new-version-reload').click()
  await expect
    // A page in the middle of its reload has no context to read: not yet
    .poll(
      () => browser.evaluate(() => 'beforeReload' in window).catch(() => true),
      { timeout: 15_000 }
    )
    .toBe(false)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('new-version-dialog')).toHaveCount(0)
})

test('« Later » closes it and leaves the page as it is', async fixtures => {
  const { browser, screen } = fixtures
  await browser.route('**/version.json', route =>
    route.fulfill({ status: 200, json: { build: 'other-build' } })
  )
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await browser.evaluate(() => {
    Object.assign(window, { beforeReload: true })
    window.dispatchEvent(new Event('twake-chat:check-version'))
  })
  await expect(screen.getByTestId('new-version-dialog')).toBeVisible({
    timeout: 15_000
  })

  await screen.getByTestId('new-version-later').click()

  await expect(screen.getByTestId('new-version-dialog')).toHaveCount(0)
  // Not offered again at once
  await browser.evaluate(() => {
    window.dispatchEvent(new Event('twake-chat:check-version'))
  })
  await expect(screen.getByTestId('new-version-dialog')).toHaveCount(0)
  expect(await browser.evaluate(() => 'beforeReload' in window)).toBe(true)
})
