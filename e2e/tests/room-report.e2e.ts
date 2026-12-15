// Reporting a room to the administrators of the homeserver, from its info.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user reports a room with a reason', async ({
  app,
  browser,
  screen
}) => {
  const name = `Report ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })

  await screen.getByTestId('info-more').click()
  await screen.getByTestId('report-room').click()
  await screen.getByTestId('reason').fill('Spam')
  await screen.getByTestId('confirm').click()

  await expect(screen.getByTestId('room-report-notice')).toContainText(
    'Room reported',
    { timeout: 30_000 }
  )
})
