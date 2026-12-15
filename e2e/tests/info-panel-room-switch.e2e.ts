// Another room opens on its conversation: the info of the room left behind
// closes, and that of the new room waits for its button.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('another room opens on its conversation, its info closed', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Info here ${stamp}`, 'the first room')
  await createRoom(`Info there ${stamp}`, 'the second room')
  await signIn({ app, browser, screen })

  await openRoom({ screen }, `Info here ${stamp}`)
  await showRoomInfo({ screen })
  await expect(screen.getByTestId('info-panel')).toBeVisible()

  await openRoom({ screen }, `Info there ${stamp}`)
  await expect(screen.getByTestId('timeline')).toContainText('the second room')
  await expect(screen.getByTestId('info-panel')).toHaveCount(0)

  // Back in the room left with its info open: its conversation, info closed.
  await openRoom({ screen }, `Info here ${stamp}`)
  await expect(screen.getByTestId('timeline')).toContainText('the first room')
  await expect(screen.getByTestId('info-panel')).toHaveCount(0)
})
