// The background of the camera blurred in a call (#1115, as Meet does): picked
// on the screen before the call (a button over the camera tile, which shows
// the effect, 2026-11-21) or in the arrow of the camera, kept by this browser
// for the next calls. Chromium of the test stack has a fake camera and can
// process video. Written for the nightly run (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn, startCall } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the blur picked over the preview before a call shows there, is kept, shown in the camera menu, and turned off there', async ({
  app,
  browser,
  screen
}) => {
  const name = `Call blur ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const previewPlays = (): Promise<boolean> =>
    browser.evaluate(() => {
      const video = document.querySelector<HTMLVideoElement>(
        '[data-testid="precall-preview"] video'
      )
      return video !== null && video.videoWidth > 0 && !video.paused
    })

  await startCall({ screen })
  // The button is drawn over the tile, no radio under the pickers any more
  const tile = screen.getByTestId('precall-preview')
  await expect(screen.getByRole('radio')).toHaveCount(0)
  await expect.poll(previewPlays, { timeout: 15_000 }).toBe(true)
  await tile.getByRole('button', { name: 'Background', exact: true }).click()
  await expect(
    screen.getByRole('menuitemradio', { name: 'No background effect' })
  ).toHaveAttribute('aria-checked', 'true')
  await expectNoAxeViolations(browser)
  await screen.getByRole('menuitemradio', { name: 'Strong blur' }).click()
  await expect(screen.getByRole('menu')).toHaveCount(0)
  // The preview is the processed camera: it keeps playing with the blur on
  await expect.poll(previewPlays, { timeout: 30_000 }).toBe(true)
  await expectNoAxeViolations(browser)

  // Kept by this browser: a new screen before the call shows it again
  await screen.getByTestId('pre-call-cancel').click()
  await expect(screen.getByTestId('pre-call-dialog')).toHaveCount(0)
  await startCall({ screen })
  await screen.getByTestId('precall-background').click()
  await expect(
    screen.getByRole('menuitemradio', { name: 'Strong blur' })
  ).toHaveAttribute('aria-checked', 'true')
  await browser.keyboard.press('Escape')
  await expect(screen.getByRole('menu')).toHaveCount(0)
  await expect.poll(previewPlays, { timeout: 30_000 }).toBe(true)

  await screen.getByTestId('join-call').click()
  await expect(screen.getByTestId('call-tile')).toHaveCount(1, {
    timeout: 30_000
  })
  await screen.getByTestId('call-camera-menu').click()
  await expect(
    screen.getByRole('menuitemradio', { name: 'Strong blur' })
  ).toHaveAttribute('aria-checked', 'true')
  await expectNoAxeViolations(browser)

  await screen
    .getByRole('menuitemradio', { name: 'No background effect' })
    .click()
  await screen.getByTestId('call-camera-menu').click()
  await expect(
    screen.getByRole('menuitemradio', { name: 'No background effect' })
  ).toHaveAttribute('aria-checked', 'true')
})
