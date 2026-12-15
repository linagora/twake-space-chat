// A right click on the image of the full-screen viewer keeps the menu of the
// browser, so that « Copy image » is offered (Clément, 2026-11-09); the menu
// of the message it was opened from stays on the bubble. Nightly only (D411).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const PHOTO = new URL('../fixtures/photo.png', import.meta.url).pathname

test('a right click on the image of the viewer keeps the menu of the browser', async ({
  app,
  browser,
  screen
}) => {
  const name = `Viewer menu ${String(Date.now())}`
  await createRoom(name, 'Viewer menu')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()
  const preview = screen.getByTestId('image-preview')
  await expect(preview.getByRole('img')).toBeVisible({ timeout: 30_000 })

  await preview.click()
  const viewer = screen.getByTestId('image-viewer')
  const image = viewer.getByRole('img', { name: 'photo.png' })
  await expect(image).toBeVisible({ timeout: 30_000 })

  // The page listens last, on the document: whatever the app did to the
  // event (the browser shows its menu only when nobody prevented it)
  await browser.evaluate(() => {
    document.addEventListener('contextmenu', event => {
      document.body.dataset.contextMenuPrevented = String(
        event.defaultPrevented
      )
    })
  })
  await image.click({ button: 'right' })

  expect(
    await browser.evaluate(() => document.body.dataset.contextMenuPrevented)
  ).toBe('false')
  await expect(screen.getByRole('menu')).toHaveCount(0)
  await expect(viewer).toBeVisible()
})
