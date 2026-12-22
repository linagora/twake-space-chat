import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user steps through the images of a room in the viewer, from the timeline and from the Media tab', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Gallery ${stamp}`, 'Two photos')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Gallery ${stamp}`)

  for (const caption of ['First photo', 'Second photo']) {
    await screen
      .getByTestId('composer-file')
      .setInputFiles(new URL('../fixtures/photo.png', import.meta.url).pathname)
    await screen.getByTestId('composer-input').fill(caption)
    await screen.getByTestId('composer-send').click()
    await expect(
      screen.getByTestId('image-preview').getByRole('img', { name: caption })
    ).toBeVisible({ timeout: 30_000 })
  }

  await screen.getByTestId('image-preview').last().click()
  const viewer = screen.getByTestId('image-viewer')
  await expect(viewer.getByRole('img', { name: 'Second photo' })).toBeVisible()
  await expect(viewer).toContainText('2 of 2')
  await expect(viewer.getByLabel('Next image')).toBeDisabled()
  await expectNoAxeViolations(browser)
  await viewer.getByLabel('Previous image').click()
  await expect(viewer).toContainText('1 of 2')
  await expect(viewer.getByLabel('Previous image')).toBeDisabled()
  await browser.keyboard.press('ArrowRight')
  await expect(viewer).toContainText('2 of 2')
  await browser.keyboard.press('ArrowLeft')
  await expect(viewer).toContainText('1 of 2')
  await browser.keyboard.press('Escape')
  await expect(viewer).toBeHidden()

  await showRoomInfo({ screen })
  await screen.getByTestId('info-tab-media').click()
  await screen.getByTestId('shared-media').getByRole('button').first().click()
  await expect(screen.getByTestId('image-viewer')).toContainText('2 of 2')
  await browser.keyboard.press('ArrowLeft')
  await expect(screen.getByTestId('image-viewer')).toContainText('1 of 2')
  await screen
    .getByTestId('image-viewer')
    .getByRole('img', { name: 'First photo' })
    .click()
  await expect(screen.getByTestId('image-viewer')).toBeVisible()
  await screen
    .getByTestId('image-viewer-backdrop')
    .click({ position: { x: 5, y: 5 } })
  await expect(screen.getByTestId('image-viewer')).toBeHidden()
})
