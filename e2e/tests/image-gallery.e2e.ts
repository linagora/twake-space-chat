import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { createRoom } from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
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

  // From the timeline: the oldest is 1, the older one to the left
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
  // At the first image the focus stays in the viewer: Escape closes it
  await browser.keyboard.press('Escape')
  await expect(viewer).toBeHidden()

  // From the Media tab of the info (the newest first): ← goes to the older
  await showRoomInfo({ screen })
  await screen.getByTestId('info-tab-media').click()
  await screen.getByTestId('shared-media').getByRole('button').first().click()
  await expect(screen.getByTestId('image-viewer')).toContainText('2 of 2')
  await browser.keyboard.press('ArrowLeft')
  await expect(screen.getByTestId('image-viewer')).toContainText('1 of 2')
  // A click on the media keeps the viewer open; one on the blank area
  // around it (the corner of the middle row, clear of the arrows) closes it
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
