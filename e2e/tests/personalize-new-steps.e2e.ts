import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user who did the first run before the update sees only the new steps, once', async ({
  app,
  browser,
  screen
}) => {
  const scaleOf = (testId: string): Promise<number> =>
    browser.evaluate(
      id =>
        document.querySelector(`[data-testid="${id}"]`)?.currentCSSZoom ?? 0,
      testId
    )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await browser.evaluate(() => {
    localStorage.setItem('twake-chat.personalized', '1')
    return true
  })
  await app.open('/')

  const dialog = screen.getByTestId('personalize-dialog')
  await expect(dialog).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('personalize-step')).toHaveText('Step 1 of 3')
  await expect(screen.getByTestId('personalize-comfortable')).toHaveCount(0)
  await expect(screen.getByTestId('personalize-theme-system')).toHaveCount(0)
  await expect(screen.getByTestId('personalize-back')).toHaveCount(0)
  await expect(screen.getByTestId('dialog-close')).toHaveCount(0)
  await expect(screen.getByTestId('personalize-more')).toHaveCount(0)
  await browser.keyboard.press('Escape')
  await expect(dialog).toBeVisible()

  await expect(screen.getByTestId('seen-style-preview')).toHaveCount(3)
  await expect(screen.getByTestId('preview-seen-names')).toHaveCount(1)
  expect(await scaleOf('preview-message')).toBeCloseTo(0.8)
  expect(await scaleOf('personalize-seen-names')).toBe(1)
  await screen.getByTestId('personalize-seen-names').click()
  await expect(screen.getByTestId('personalize-seen-names')).toBeChecked()
  await expectNoAxeViolations(browser)

  await screen.getByTestId('personalize-next').click()
  await expect(screen.getByTestId('personalize-step')).toHaveText('Step 2 of 3')
  await expect(screen.getByTestId('composer-style-preview')).toHaveCount(2)
  await expect(screen.getByRole('radio', { checked: true })).toHaveCount(1)
  await screen.getByTestId('personalize-composer-compact').click()
  await expect(screen.getByTestId('personalize-composer-compact')).toBeChecked()
  await expectNoAxeViolations(browser)

  await screen.getByTestId('personalize-next').click()
  await expect(screen.getByTestId('personalize-step')).toHaveText('Step 3 of 3')
  await expect(screen.getByTestId('align-preview')).toHaveCount(2)
  await screen.getByTestId('personalize-align-left').click()
  await expect(screen.getByTestId('personalize-align-left')).toBeChecked()
  await expect(screen.getByTestId('personalize-next')).toHaveCount(0)
  await expectNoAxeViolations(browser)
  await screen.getByTestId('personalize-done').click()
  await expect(dialog).toHaveCount(0)

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await expect(screen.getByTestId('seen-style-names')).toBeChecked()
  await expect(screen.getByTestId('composer-style-compact')).toBeChecked()
  await expect(screen.getByTestId('align-left')).toBeChecked()
  expect(await scaleOf('preview-message')).toBeCloseTo(0.8)
  expect(await scaleOf('seen-style-names')).toBe(1)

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

  await screen.getByTestId('personalize-done').click()
  await expect(screen.getByTestId('personalize-dialog')).toHaveCount(0)
  await app.open('/')
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('personalize-dialog')).toHaveCount(0)
})
