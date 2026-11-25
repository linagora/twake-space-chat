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
// eye beside « Aa » shows the message as the bubble will, read-only; pressed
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
