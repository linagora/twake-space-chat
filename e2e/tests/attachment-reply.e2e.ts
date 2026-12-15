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

test('a photo sent during a reply answers the quoted message', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const quoted = `Where is the photo ${stamp}`
  await createRoom(`Reply photo ${stamp}`, quoted)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Reply photo ${stamp}`)

  const message = screen.getByTestId('message').filter({ hasText: quoted })
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-reply').click()
  await expect(screen.getByTestId('composer-context')).toBeVisible()

  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  // The reply stays on while the photo waits above the field
  await expect(screen.getByTestId('composer-attachment')).toBeVisible()
  await expect(screen.getByTestId('composer-context')).toBeVisible()
  await screen.getByTestId('composer-send').click()

  // The image shows the quote, and the reply is over
  const sent = screen
    .getByTestId('message')
    .filter({ has: screen.getByTestId('image-preview') })
  await expect(sent.getByTestId('message-quote')).toContainText(quoted, {
    timeout: 30_000
  })
  await expect(screen.getByTestId('composer-context')).toBeHidden()
})

test('after a photo is sent or removed the message field has the focus', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Focus photo ${stamp}`, 'Show me')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Focus photo ${stamp}`)
  const tile = screen.getByTestId('composer-attachment')

  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  await tile.getByRole('button', { name: 'Remove photo.png' }).click()
  await expect(tile).toBeHidden()
  await expect(screen.getByTestId('composer-input')).toBeFocused()

  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  await screen.getByTestId('composer-send').click()
  await expect(tile).toBeHidden()
  await expect(screen.getByTestId('composer-input')).toBeFocused()
})
