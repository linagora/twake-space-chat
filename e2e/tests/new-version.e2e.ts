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
    window.dispatchEvent(new Event('twake:check-version'))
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

test('the dialog names the app, shows its banner and offers Not now before Reload', async fixtures => {
  const { browser, screen } = fixtures
  await browser.route('**/version.json', route =>
    route.fulfill({ status: 200, json: { build: 'other-build' } })
  )
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await browser.evaluate(() => {
    window.dispatchEvent(new Event('twake:check-version'))
  })
  await expect(screen.getByTestId('new-version-dialog')).toBeVisible({
    timeout: 15_000
  })

  // The title says which app was updated
  await expect(screen.getByTestId('new-version-dialog')).toContainText(
    'Twake Chat'
  )

  // The banner is decorative (no name, hidden from assistive tech) and loads;
  // no chained locator in the runner: read it in the page
  await expect
    .poll(
      () =>
        browser.evaluate(() => {
          const img = document.querySelector<HTMLImageElement>(
            '[data-testid="new-version-dialog"] img[src*="mascot-new-version"]'
          )
          return img === null
            ? 'missing'
            : `${img.alt === ''}|${img.getAttribute('aria-hidden')}|${img.naturalWidth > 0}`
        }),
      { timeout: 15_000 }
    )
    .toBe('true|true|true')

  // « Not now » comes before « Reload »
  const notNow = (await screen
    .getByTestId('new-version-not-now')
    .boundingBox())!
  const reload = (await screen.getByTestId('new-version-reload').boundingBox())!
  expect(notNow.x).toBeLessThan(reload.x)
})

test('the dialog lists the release notes the served build comes with', async fixtures => {
  const { browser, screen } = fixtures
  await browser.route('**/version.json', route =>
    route.fulfill({
      status: 200,
      json: {
        build: 'other-build',
        notes: { en: '- First change\n- Second change' }
      }
    })
  )
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await browser.evaluate(() => {
    window.dispatchEvent(new Event('twake:check-version'))
  })
  await expect(screen.getByTestId('new-version-dialog')).toBeVisible({
    timeout: 15_000
  })

  // One list item per line of the notes, in their order, without the dash;
  // no chained locator in the runner: read them in the page
  await expect
    .poll(
      () =>
        browser.evaluate(() =>
          Array.from(
            document.querySelectorAll(
              '[data-testid="new-version-dialog"] [role="listitem"], [data-testid="new-version-dialog"] li'
            ),
            item => item.textContent.trim()
          )
        ),
      { timeout: 15_000 }
    )
    .toEqual(['First change', 'Second change'])
  await expect(
    screen.getByRole('listitem').filter({ hasText: 'First change' })
  ).toBeVisible()
  await expect(
    screen.getByRole('listitem').filter({ hasText: 'Second change' })
  ).toBeVisible()

  // The reload is still offered under the notes
  await expect(screen.getByTestId('new-version-reload')).toBeVisible()
  await expect(screen.getByTestId('new-version-reload')).toHaveText('Reload')
})

test('« Not now » closes it and leaves the page as it is', async fixtures => {
  const { browser, screen } = fixtures
  await browser.route('**/version.json', route =>
    route.fulfill({ status: 200, json: { build: 'other-build' } })
  )
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await browser.evaluate(() => {
    Object.assign(window, { beforeReload: true })
    window.dispatchEvent(new Event('twake:check-version'))
  })
  await expect(screen.getByTestId('new-version-dialog')).toBeVisible({
    timeout: 15_000
  })

  await screen.getByTestId('new-version-not-now').click()

  await expect(screen.getByTestId('new-version-dialog')).toHaveCount(0)
  // That build is not offered again
  await browser.evaluate(() => {
    window.dispatchEvent(new Event('twake:check-version'))
  })
  await expect(screen.getByTestId('new-version-dialog')).toHaveCount(0)
  expect(await browser.evaluate(() => 'beforeReload' in window)).toBe(true)
})
