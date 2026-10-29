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

test('a photo sent during a reply answers the quoted message', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const quoted = `Where is the photo ${stamp}`
  await createRoom(`Reply photo ${stamp}`, quoted)
  await signIn(fixtures)
  await openRoom(fixtures, `Reply photo ${stamp}`)

  const message = screen.getByTestId('message').filter({ hasText: quoted })
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-reply').click()
  await expect(screen.getByTestId('composer-context')).toBeVisible()

  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()

  // The image shows the quote, and the reply is over
  const sent = screen
    .getByTestId('message')
    .filter({ has: screen.getByTestId('image-preview') })
  await expect(sent.getByTestId('message-quote')).toContainText(quoted, {
    timeout: 30_000
  })
  await expect(screen.getByTestId('composer-context')).toBeHidden()
})

test('after a photo is sent or cancelled the message field has the focus', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Focus photo ${stamp}`, 'Show me')
  await signIn(fixtures)
  await openRoom(fixtures, `Focus photo ${stamp}`)
  const dialog = screen.getByTestId('attachment-dialog')

  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toBeHidden()
  await expect(screen.getByTestId('composer-input')).toBeFocused()

  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  await dialog.getByTestId('composer-send').click()
  await expect(dialog).toBeHidden()
  await expect(screen.getByTestId('composer-input')).toBeFocused()
})
