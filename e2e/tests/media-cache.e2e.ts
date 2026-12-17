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

test('an avatar shown in two sizes is fetched once', async ({
  app,
  browser,
  screen
}) => {
  const name = `Avatars ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect
    .poll(() =>
      browser.evaluate(() => navigator.serviceWorker.controller !== null)
    )
    .toBe(true)
  const urls = await mediaEntries({ browser })
  expect(new Set(urls).size).toBe(urls.length)
  for (const url of urls) expect(url).toMatch(/width=(96|320)&/)
})

test('an image of an unencrypted room is still shown after a reload (D536)', async ({
  app,
  browser,
  screen
}) => {
  const name = `Reload ${String(Date.now())}`
  await createRoom(name, 'Image')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect
    .poll(() =>
      browser.evaluate(() => navigator.serviceWorker.controller !== null)
    )
    .toBe(true)
  await screen.getByTestId('composer-file').setInputFiles(PICTURE)
  await screen.getByTestId('composer-send').click()
  await expect(screen.getByTestId('image-preview')).toBeVisible({
    timeout: 30_000
  })
  await expect(
    screen
      .getByTestId('message')
      .filter({ has: screen.getByTestId('image-preview') })
      .getByTestId('read-ticks')
  ).toHaveAttribute('aria-label', 'Sent', { timeout: 30_000 })
  await browser.reload()
  await openRoom({ screen }, name)
  await expect
    .poll(
      () =>
        browser.evaluate(() =>
          [
            ...document.querySelectorAll('[data-testid="image-preview"] img')
          ].some(img => (img as HTMLImageElement).naturalWidth > 0)
        ),
      { timeout: 30_000 }
    )
    .toBe(true)
})
