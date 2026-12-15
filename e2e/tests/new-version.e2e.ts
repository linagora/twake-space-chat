// A tab opened before a deployment runs the old build and just looks buggy (a
// thread message that never left, fixed by a hard refresh): once the server
// serves another build, the tab offers a reload
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn, type Fixtures } from './flows'
import { createPublicRoom, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const HOMESERVER = 'http://127.0.0.1:8008'

/**
 * The deployment names its Release notes room (`RELEASE_NOTES_ROOM`, an id
 * or an alias), and serves another build than the one of the tab: the dialog
 * is on screen. Written, never run on a pull request (D616).
 */
async function newBuildWithReleaseNotesIn(
  fixtures: Fixtures,
  room: string
): Promise<void> {
  const { browser, screen } = fixtures
  // The `.env.js` of the deployment takes the place of the one of e2e.config.ts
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

/** « Reload », then the page that loads after it. */
async function reloadToNewBuild({
  browser,
  screen
}: Pick<Fixtures, 'browser' | 'screen'>): Promise<void> {
  await screen.getByTestId('new-version-reload').click()
  // A full load: the mark on the page is gone
  await expect
    .poll(
      () => browser.evaluate(() => 'beforeReload' in window).catch(() => true),
      { timeout: 15_000 }
    )
    .toBe(false)
}

// Need of 2026-11-25 (Clément): after « Reload » the user lands on the
// Release notes room of their deployment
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
  // Named by its alias, as a deployment may: bob's room, alice not in it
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
  // The preview of the room, with Join (D581)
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
  // The server now serves another build than the one of this tab
  await browser.route('**/version.json', route =>
    route.fulfill({ status: 200, json: { build: 'other-build' } })
  )
  await signIn({ app, browser, screen })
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
  // That build is not offered again
  await browser.evaluate(() => {
    window.dispatchEvent(new Event('twake:check-version'))
  })
  await expect(screen.getByTestId('new-version-dialog')).toHaveCount(0)
  expect(await browser.evaluate(() => 'beforeReload' in window)).toBe(true)
})
