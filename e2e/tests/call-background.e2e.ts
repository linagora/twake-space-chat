// The background of the camera blurred in a call (#1115, as Meet does): picked
// on the screen before the call or in the arrow of the camera, kept by this
// browser for the next calls. Chromium of the test stack has a fake camera and
// can process video. Written for the nightly run (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn, startCall } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the blur picked before a call is kept, shown in the camera menu, and turned off there', async fixtures => {
  const { screen, browser } = fixtures
  const name = `Call blur ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, name)

  await startCall(fixtures)
  await expect(
    screen.getByRole('radio', { name: 'No background effect' })
  ).toBeChecked()
  await screen.getByRole('radio', { name: 'Strong blur' }).check()
  await expectNoAxeViolations(browser)

  // Kept by this browser: a new screen before the call shows it again
  await screen.getByTestId('pre-call-dialog').press('Escape')
  await startCall(fixtures)
  await expect(screen.getByRole('radio', { name: 'Strong blur' })).toBeChecked()

  await screen.getByTestId('join-call').click()
  await expect(screen.getByTestId('call-tile')).toHaveCount(1, {
    timeout: 30_000
  })
  await screen.getByTestId('call-camera-menu').click()
  await expect(
    screen.getByRole('menuitemradio', { name: 'Strong blur' })
  ).toHaveAttribute('aria-checked', 'true')
  await expectNoAxeViolations(browser)

  await screen
    .getByRole('menuitemradio', { name: 'No background effect' })
    .click()
  await screen.getByTestId('call-camera-menu').click()
  await expect(
    screen.getByRole('menuitemradio', { name: 'No background effect' })
  ).toHaveAttribute('aria-checked', 'true')
})
