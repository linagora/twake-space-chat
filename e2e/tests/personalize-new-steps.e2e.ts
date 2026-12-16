import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

/*
 * The first-run dialog is versioned (need of Clément, 2026-11-14): a user who
 * did the first run of an older release sees the steps added since, alone,
 * once. Written, not run here: the suite runs every night on main (D616).
 */
test('a user who did the first run before the update sees only the new steps, once', async ({
  app,
  browser,
  screen
}) => {
  // The scale the browser draws the first element of a test id at
  const scaleOf = (testId: string): Promise<number> =>
    browser.evaluate(
      id =>
        document.querySelector(`[data-testid="${id}"]`)?.currentCSSZoom ?? 0,
      testId
    )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // The mark of the first release: the three first steps seen, nothing more
  await browser.evaluate(() => {
    localStorage.setItem('twake-chat.personalized', '1')
    return true
  })
  await app.open('/')

  const dialog = screen.getByTestId('personalize-dialog')
  await expect(dialog).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('personalize-step')).toHaveText('Step 1 of 3')
  // Neither the layout nor the order of the list nor the theme again
  await expect(screen.getByTestId('personalize-comfortable')).toHaveCount(0)
  await expect(screen.getByTestId('personalize-theme-system')).toHaveCount(0)
  await expect(screen.getByTestId('personalize-back')).toHaveCount(0)
  // Mandatory: no cross, no « More options », Escape leaves it open
  await expect(screen.getByTestId('dialog-close')).toHaveCount(0)
  await expect(screen.getByTestId('personalize-more')).toHaveCount(0)
  await browser.keyboard.press('Escape')
  await expect(dialog).toBeVisible()

  // Read receipts: one card per choice, each with its live preview
  await expect(screen.getByTestId('seen-style-preview')).toHaveCount(3)
  await expect(screen.getByTestId('preview-seen-names')).toHaveCount(1)
  // Drawn 20 % smaller (Clément, 2026-12-02), the radio at its own size
  expect(await scaleOf('preview-message')).toBeCloseTo(0.8)
  expect(await scaleOf('personalize-seen-names')).toBe(1)
  await screen.getByTestId('personalize-seen-names').click()
  await expect(screen.getByTestId('personalize-seen-names')).toBeChecked()
  await expectNoAxeViolations(browser)

  // The message field: Modern and Compact, drawn
  await screen.getByTestId('personalize-next').click()
  await expect(screen.getByTestId('personalize-step')).toHaveText('Step 2 of 3')
  await expect(screen.getByTestId('composer-style-preview')).toHaveCount(2)
  // One card is preselected, by the arm of the account
  await expect(screen.getByRole('radio', { checked: true })).toHaveCount(1)
  await screen.getByTestId('personalize-composer-compact').click()
  await expect(screen.getByTestId('personalize-composer-compact')).toBeChecked()
  await expectNoAxeViolations(browser)

  // The messages: mine on the right, or everything on the left
  await screen.getByTestId('personalize-next').click()
  await expect(screen.getByTestId('personalize-step')).toHaveText('Step 3 of 3')
  await expect(screen.getByTestId('align-preview')).toHaveCount(2)
  await screen.getByTestId('personalize-align-left').click()
  await expect(screen.getByTestId('personalize-align-left')).toBeChecked()
  await expect(screen.getByTestId('personalize-next')).toHaveCount(0)
  await expectNoAxeViolations(browser)
  await screen.getByTestId('personalize-done').click()
  await expect(dialog).toHaveCount(0)

  // The message field is saved on leaving its step: the settings hold it
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await expect(screen.getByTestId('seen-style-names')).toBeChecked()
  await expect(screen.getByTestId('composer-style-compact')).toBeChecked()
  await expect(screen.getByTestId('align-left')).toBeChecked()
  // The same smaller examples as in the dialog
  expect(await scaleOf('preview-message')).toBeCloseTo(0.8)
  expect(await scaleOf('seen-style-names')).toBe(1)

  // Once: the next load, here or on another browser of the account, is quiet
  await app.open('/')
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('personalize-dialog')).toHaveCount(0)
  await browser.evaluate(() => {
    localStorage.removeItem('twake-chat.personalized')
    return true
  })
  await app.open('/')
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('personalize-dialog')).toHaveCount(0)
})

test('a user who has seen every step is not asked again', async ({
  app,
  browser,
  screen
}) => {
  // signIn marks every step seen in this browser
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await app.open('/')

  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('personalize-dialog')).toHaveCount(0)
})

test('a user who saw the old message field step is asked the new one, alone', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await browser.evaluate(() => {
    localStorage.setItem(
      'twake-chat.personalized',
      JSON.stringify([
        'density',
        'order',
        'theme',
        'seen-style',
        'composer',
        'align'
      ])
    )
    return true
  })
  await app.open('/')

  await expect(screen.getByTestId('personalize-dialog')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('personalize-step')).toHaveText('Step 1 of 1')
  await expect(screen.getByTestId('dialog-close')).toHaveCount(0)
  await expect(screen.getByTestId('personalize-more')).toHaveCount(0)
  await browser.keyboard.press('Escape')
  await expect(screen.getByTestId('personalize-dialog')).toBeVisible()
  await expect(screen.getByTestId('personalize-composer-new')).toBeVisible()
  await expect(screen.getByTestId('personalize-composer-compact')).toBeVisible()
  await expectNoAxeViolations(browser)

  // Done confirms the preselected card, and the dialog does not come back
  await screen.getByTestId('personalize-done').click()
  await expect(screen.getByTestId('personalize-dialog')).toHaveCount(0)
  await app.open('/')
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('personalize-dialog')).toHaveCount(0)
})
