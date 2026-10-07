import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user copies the recovery key ToM keeps, after a warning', async fixtures => {
  const { screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-security').click()

  // Masked, as in the Flutter client: the key never shows on the screen
  const row = screen.getByTestId('recovery-key')
  await expect(row).toContainText('•'.repeat(32), { timeout: 30_000 })

  await row.getByTestId('recovery-key-copy').click()
  const warning = screen.getByRole('dialog')
  await expect(warning).toContainText('do not share it')
  await warning.getByRole('button', { name: 'Copy' }).click()

  // Copied, or told so where the browser refuses the clipboard
  await expect(screen.getByTestId('settings-security')).toContainText(
    /Recovery key copied|could not be copied/
  )
})
