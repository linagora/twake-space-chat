import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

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

  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  await expect(screen.getByTestId('composer-attachment')).toBeVisible()

  await openRoom({ screen }, `Draft file B ${stamp}`)
  await expect(screen.getByTestId('composer-attachment')).toBeHidden()

  await openRoom({ screen }, `Draft file A ${stamp}`)
  await expect(screen.getByTestId('composer-attachment')).toBeVisible()
  await screen.getByTestId('composer-send').click()
  await expect(screen.getByTestId('composer-attachment')).toBeHidden()
  await expect(screen.getByTestId('image-preview')).toBeVisible({
    timeout: 30_000
  })
})
