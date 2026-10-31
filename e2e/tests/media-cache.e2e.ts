// Avatars and images of an unencrypted room come from the media URL of the
// homeserver through the service worker, and a thumbnail is fetched once.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const PICTURE = new URL('../fixtures/photo.png', import.meta.url).pathname

const mediaEntries = (fixtures: {
  browser: { evaluate: <T>(fn: () => T) => Promise<T> }
}): Promise<string[]> =>
  fixtures.browser.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .map(entry => entry.name)
      .filter(name => name.includes('/_matrix/client/v1/media/thumbnail/'))
  )

test('an avatar shown in two sizes is fetched once', async fixtures => {
  const name = `Avatars ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await expect
    .poll(() =>
      fixtures.browser.evaluate(
        () => navigator.serviceWorker.controller !== null
      )
    )
    .toBe(true)
  const urls = await mediaEntries(fixtures)
  // One thumbnail per person and bucket, never one per drawn size
  expect(new Set(urls).size).toBe(urls.length)
  for (const url of urls) expect(url).toMatch(/width=(96|320)&/)
})

test('an image of an unencrypted room is still shown after a reload (D536)', async fixtures => {
  const { screen } = fixtures
  const name = `Reload ${String(Date.now())}`
  await createRoom(name, 'Image')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await expect
    .poll(() =>
      fixtures.browser.evaluate(
        () => navigator.serviceWorker.controller !== null
      )
    )
    .toBe(true)
  await screen.getByTestId('composer-file').setInputFiles(PICTURE)
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()
  // Sent before the page goes: a reload would cut the upload short
  await expect(screen.getByTestId('image-preview')).toBeVisible({
    timeout: 30_000
  })
  await expect(
    screen
      .getByTestId('message')
      .filter({ has: screen.getByTestId('image-preview') })
      .getByTestId('read-ticks')
  ).toHaveAttribute('aria-label', 'Sent', { timeout: 30_000 })
  await fixtures.browser.reload()
  await openRoom(fixtures, name)
  // Shown, not a broken picture: drawn by the browser with a size
  await expect
    .poll(
      () =>
        fixtures.browser.evaluate(() =>
          [
            ...document.querySelectorAll('[data-testid="image-preview"] img')
          ].some(img => (img as HTMLImageElement).naturalWidth > 0)
        ),
      { timeout: 30_000 }
    )
    .toBe(true)
})
