// An image of the viewer is always a blob, never the media URL of the
// homeserver: « Save image as… » bypasses the service worker that holds its
// token and would save the JSON error (#1254). The real dialog of the browser
// cannot be driven: the source of the <img> says what it would save.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const PHOTO = new URL('../fixtures/photo.png', import.meta.url).pathname

test('the image of the viewer is a blob, so « Save image as… » saves the picture', async ({
  app,
  browser,
  screen
}) => {
  const name = `Viewer blob ${String(Date.now())}`
  await createRoom(name, 'Viewer blob')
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
  await expect(viewer.getByRole('img', { name: 'photo.png' })).toBeVisible({
    timeout: 30_000
  })
  await expect
    .poll(
      () =>
        browser.evaluate(
          () =>
            document
              .querySelector('[data-testid="image-viewer"] img')
              ?.getAttribute('src') ?? ''
        ),
      { timeout: 30_000 }
    )
    .toMatch(/^blob:/)
})
