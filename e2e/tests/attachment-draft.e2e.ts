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

test('a file waiting in the composer is still there after another room is opened', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Draft file A ${stamp}`, 'First room')
  await createRoom(`Draft file B ${stamp}`, 'Second room')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Draft file A ${stamp}`)

  // A file alone, no text, not sent
  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  await expect(screen.getByTestId('composer-attachment')).toBeVisible()

  // Another room does not show it
  await openRoom({ screen }, `Draft file B ${stamp}`)
  await expect(screen.getByTestId('composer-attachment')).toBeHidden()

  // Back: the file waits, and goes out from its own room
  await openRoom({ screen }, `Draft file A ${stamp}`)
  await expect(screen.getByTestId('composer-attachment')).toBeVisible()
  await screen.getByTestId('composer-send').click()
  await expect(screen.getByTestId('composer-attachment')).toBeHidden()
  await expect(screen.getByTestId('image-preview')).toBeVisible({
    timeout: 30_000
  })
})
