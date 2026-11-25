import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// The Markdown preview of the composer (asked by Clément, 2026-11-25): the
// eye in the top-right corner of the field shows the message as the bubble will, read-only; pressed
// again, the raw Markdown is back, unchanged, the caret in the field.
test('the eye shows the message rendered, then gives the raw Markdown back to edit', async fixtures => {
  const { browser, screen } = fixtures
  const name = `Composer preview ${String(Date.now())}`
  await createRoom(name, 'Preview before sending')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  const input = screen.getByTestId('composer-input')
  const eye = screen.getByTestId('composer-preview-toggle')

  // Nothing to preview yet
  await expect(eye).toBeVisible()
  await expect(eye).toBeDisabled()

  await input.click()
  await input.pressSequentially('Salut **ça va** ?')
  await expect(input).toHaveText('Salut **ça va** ?')
  await expect(eye).toBeEnabled()
  await expect(eye).toHaveAttribute('aria-pressed', 'false')

  await eye.click()
  const preview = screen.getByTestId('composer-preview')
  await expect(eye).toHaveAttribute('aria-pressed', 'true')
  await expect(preview).toBeVisible()
  await expect(preview).toHaveText('Salut ça va ?')
  await expect(screen.getByTestId('composer-input')).toHaveCount(0)
  // Bold shown as bold, as the bubble draws it
  expect(
    await browser.evaluate(
      () =>
        document.querySelector('[data-testid="composer-preview"] strong')
          ?.textContent ?? null
    )
  ).toBe('ça va')

  await eye.click()
  await expect(eye).toHaveAttribute('aria-pressed', 'false')
  await expect(screen.getByTestId('composer-preview')).toHaveCount(0)
  await expect(screen.getByTestId('composer-input')).toHaveText(
    'Salut **ça va** ?'
  )
  await expect(screen.getByTestId('composer-input')).toBeFocused()

  // A click on the preview goes back to editing too
  await eye.click()
  await screen.getByTestId('composer-preview').click()
  await expect(screen.getByTestId('composer-input')).toBeFocused()
  await expect(screen.getByTestId('composer-input')).toHaveText(
    'Salut **ça va** ?'
  )

  // Sent from the preview: the message goes, the preview is off
  await eye.click()
  await screen.getByTestId('composer-send').click()
  await expect(
    screen.getByTestId('message').filter({ hasText: 'ça va' })
  ).toBeVisible()
  await expect(screen.getByTestId('composer-preview')).toHaveCount(0)
  await expect(eye).toHaveAttribute('aria-pressed', 'false')
  await expect(eye).toBeDisabled()
})

// « L'oeil doit être dans le coin en haut à droite, au-dessus du bouton bleu
// d'envoi » (Clément, 2026-11-25): on the top edge of the field, at its
// right, over Send; it keeps that place while the preview shows.
test('the eye sits in the top-right corner of the field, above Send', async fixtures => {
  const { screen } = fixtures
  const name = `Preview eye ${String(Date.now())}`
  await createRoom(name, 'Where the eye is')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  const input = screen.getByTestId('composer-input')
  await input.click()
  await input.pressSequentially('Salut **ça va** ?')
  const eye = screen.getByTestId('composer-preview-toggle')
  await expect(eye).toBeEnabled()
  await expect(screen.getByTestId('composer-send')).toBeVisible()

  const field = (await screen.getByTestId('composer-field').boundingBox())!
  const send = (await screen.getByTestId('composer-send').boundingBox())!
  const before = (await eye.boundingBox())!
  // Top-right corner of the field: inside it, close to its right and top edges
  expect(before.x).toBeGreaterThanOrEqual(field.x)
  expect(before.x + before.width).toBeLessThanOrEqual(field.x + field.width + 1)
  expect(field.x + field.width - (before.x + before.width)).toBeLessThan(16)
  expect(before.y).toBeGreaterThanOrEqual(field.y - 1)
  expect(before.y - field.y).toBeLessThan(16)
  // Above Send: over the text, its centre within the span of Send
  expect(before.y + before.height).toBeLessThanOrEqual(send.y + 1)
  const centre = before.x + before.width / 2
  expect(centre).toBeGreaterThanOrEqual(send.x)
  expect(centre).toBeLessThanOrEqual(send.x + send.width)

  // On: the eye has not moved, the field has not jumped
  await eye.click()
  await expect(screen.getByTestId('composer-preview')).toBeVisible()
  const during = (await eye.boundingBox())!
  expect(Math.abs(during.x - before.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(during.y - before.y)).toBeLessThanOrEqual(1)
  const fieldDuring = (await screen
    .getByTestId('composer-field')
    .boundingBox())!
  expect(Math.abs(fieldDuring.y - field.y)).toBeLessThanOrEqual(1)
})

// « / » at the start of a line lists the block formats (Quentin, 2026-11-25):
// « /code » then Enter opens the code card of D35, nothing is sent.
test('« /code » then Enter opens the code card, nothing sent', async fixtures => {
  const { screen } = fixtures
  const name = `Slash formats ${String(Date.now())}`
  await createRoom(name, 'Formats after a slash')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  const input = screen.getByTestId('composer-input')

  await input.click()
  await input.pressSequentially('/code')
  await expect(screen.getByRole('listbox')).toBeVisible()
  await expect(screen.getByRole('option', { name: /Code block/ })).toBeVisible()
  await input.press('Enter')

  await expect(screen.getByRole('listbox')).toHaveCount(0)
  await expect(screen.getByTestId('composer-code-card')).toBeVisible()
  await expect(screen.getByTestId('composer-code')).toBeFocused()
  await expect(screen.getByTestId('composer-input')).not.toContainText('/code')
  await expect(
    screen.getByTestId('message').filter({ hasText: '/code' })
  ).toHaveCount(0)
})
