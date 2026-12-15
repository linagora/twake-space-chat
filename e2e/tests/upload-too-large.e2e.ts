import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const PHOTO = new URL('../fixtures/photo.png', import.meta.url).pathname

test('a file larger than the server accepts is refused with the limit named, and its bubble is dropped (#1252)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Too large ${stamp}`, 'Hello')
  // The server says it takes 100 bytes at most (authenticated and legacy path)
  await browser.route('**/_matrix/**/media/*/config', route =>
    route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      json: { 'm.upload.size': 100 }
    })
  )
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Too large ${stamp}`)

  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  await screen.getByTestId('composer-send').click()

  // A toast names the file and the limit
  await expect(
    screen.getByText(/photo\.png is larger than the server accepts \(.+\)\./)
  ).toBeVisible({ timeout: 30_000 })

  // No bubble stays, nothing was sent
  await expect(screen.getByTestId('image-preview')).toHaveCount(0)
  await expect(screen.getByTestId('composer-attachment')).toBeHidden()
})
