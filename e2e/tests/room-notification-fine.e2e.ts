// « Advanced settings » of a room: the level (« Only @mentions »), the
// length of a mute (« For 1 hour ») and « Suppress @room » are kept, and
// the dialog shows all three when it is opened again.
//
// Written, never run by hand: the e2e run nightly on main (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { bobRoomAliceJoined } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the level, the length of a mute and « Suppress @room » of a room are kept', async ({
  app,
  browser,
  screen
}) => {
  const room = `Fine notifications ${String(Date.now())}`
  await bobRoomAliceJoined(room)

  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)
  await showRoomInfo({ screen })

  const openDialog = async () => {
    await screen.getByTestId('info-more').click({ timeout: 30_000 })
    await screen.getByRole('menuitem', { name: /Advanced settings/ }).click()
    const dialog = screen.getByRole('dialog', { name: 'Advanced settings' })
    await expect(dialog).toBeVisible()
    return dialog
  }

  const dialog = await openDialog()
  await dialog.getByRole('radio', { name: 'Only @mentions' }).check()
  await dialog.getByRole('combobox', { name: 'Mute duration' }).click()
  await screen.getByRole('option', { name: 'For 1 hour' }).click()
  const suppress = dialog.getByRole('switch', { name: 'Suppress @room' })
  await suppress.click()
  await expect(suppress).toBeChecked()

  // Closed and opened again: the three choices are still there
  await browser.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  const again = await openDialog()
  await expect(
    again.getByRole('radio', { name: 'Only @mentions' })
  ).toBeChecked()
  await expect(
    again.getByRole('combobox', { name: 'Mute duration' })
  ).toHaveText(/^Until \d{1,2}:\d{2}/)
  await expect(
    again.getByRole('switch', { name: 'Suppress @room' })
  ).toBeChecked()
})
