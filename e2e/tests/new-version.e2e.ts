import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn, type Fixtures } from './flows'
import { createPublicRoom, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const HOMESERVER = 'http://127.0.0.1:8008'

async function newBuildWithReleaseNotesIn(
  fixtures: Fixtures,
  room: string
): Promise<void> {
  const { browser, screen } = fixtures
  await browser.route('**/.env.js', route =>
    route.fulfill({
      status: 200,
      contentType: 'text/javascript',
      body: [
        `window.HOMESERVER_URL = '${HOMESERVER}'`,
        `window.RELEASE_NOTES_ROOM = '${room}'`
      ].join('\n')
    })
  )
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
}

async function reloadToNewBuild({
  browser,
  screen
}: Pick<Fixtures, 'browser' | 'screen'>): Promise<void> {
  await screen.getByTestId('new-version-reload').click()
  await expect
    .poll(
      () => browser.evaluate(() => 'beforeReload' in window).catch(() => true),
      { timeout: 15_000 }
    )
    .toBe(false)
}

test('« Reload » lands on the Release notes room of the deployment', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(
    `Release notes ${stamp}`,
    `What is new ${stamp}`
  )
  await newBuildWithReleaseNotesIn({ app, browser, screen }, roomId)

  await reloadToNewBuild({ browser, screen })

  await expect
    .poll(() => browser.evaluate(() => decodeURIComponent(location.pathname)), {
      timeout: 30_000
    })
    .toBe(`/rooms/${roomId}`)
  await expect(
    screen.getByTestId('message').filter({ hasText: `What is new ${stamp}` })
  ).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('new-version-dialog')).toHaveCount(0)
})

test('a user not in the Release notes room lands on its preview, and joins it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const alias = `release-notes-${stamp}`
  await createPublicRoom(`Release notes ${stamp}`, { alias })
  await newBuildWithReleaseNotesIn(
    { app, browser, screen },
    `#${alias}:localhost`
  )

  await reloadToNewBuild({ browser, screen })

  await expect
    .poll(() => browser.evaluate(() => decodeURIComponent(location.pathname)), {
      timeout: 30_000
    })
    .toBe(`/rooms/#${alias}:localhost`)
  await expect(screen.getByTestId('room-unavailable')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('room-unavailable')).toContainText(
    `Release notes ${stamp}`
  )
  await screen.getByTestId('room-unavailable-join').click()
  await expect(screen.getByTestId('room-unavailable')).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(screen.getByTestId('new-version-dialog')).toHaveCount(0)
})

test('a tab older than the build served offers a reload, which reloads it', async ({
  app,
  browser,
  screen
}) => {
  await browser.route('**/version.json', route =>
    route.fulfill({ status: 200, json: { build: 'other-build' } })
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('new-version-dialog')).toHaveCount(0)

  await browser.evaluate(() => {
    window.dispatchEvent(new Event('twake:check-version'))
  })
  await expect(screen.getByTestId('new-version-dialog')).toBeVisible({
    timeout: 15_000
  })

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

test('the dialog names the app, shows its banner and offers Not now before Reload', async ({
  app,
  browser,
  screen
}) => {
  await browser.route('**/version.json', route =>
    route.fulfill({ status: 200, json: { build: 'other-build' } })
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await browser.evaluate(() => {
    window.dispatchEvent(new Event('twake:check-version'))
  })
  await expect(screen.getByTestId('new-version-dialog')).toBeVisible({
    timeout: 15_000
  })

  await expect(screen.getByTestId('new-version-dialog')).toContainText(
    'Twake Chat'
  )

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

  const notNow = (await screen
    .getByTestId('new-version-not-now')
    .boundingBox())!
  const reload = (await screen.getByTestId('new-version-reload').boundingBox())!
  expect(notNow.x).toBeLessThan(reload.x)
})

test('the dialog lists the release notes the served build comes with', async ({
  app,
  browser,
  screen
}) => {
  await browser.route('**/version.json', route =>
    route.fulfill({
      status: 200,
      json: {
        build: 'other-build',
        notes: { en: '- First change\n- Second change' }
      }
    })
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await browser.evaluate(() => {
    window.dispatchEvent(new Event('twake:check-version'))
  })
  await expect(screen.getByTestId('new-version-dialog')).toBeVisible({
    timeout: 15_000
  })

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

  await expect(screen.getByTestId('new-version-reload')).toBeVisible()
  await expect(screen.getByTestId('new-version-reload')).toHaveText('Reload')
})

test('« Not now » closes it and leaves the page as it is', async ({
  app,
  browser,
  screen
}) => {
  await browser.route('**/version.json', route =>
    route.fulfill({ status: 200, json: { build: 'other-build' } })
  )
  await signIn({ app, browser, screen })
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
  await browser.evaluate(() => {
    window.dispatchEvent(new Event('twake:check-version'))
  })
  await expect(screen.getByTestId('new-version-dialog')).toHaveCount(0)
  expect(await browser.evaluate(() => 'beforeReload' in window)).toBe(true)
})
