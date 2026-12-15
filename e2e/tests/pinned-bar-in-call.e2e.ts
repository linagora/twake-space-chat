// In a meeting the band of the pinned messages is not needed (Clément,
// 2026-11-25): it shows above the conversation, goes while the user is in
// the call of the room, and comes back once the user left it. Written for
// the nightly run (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn, startCall } from './flows'
import { alicePins, bobSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the band of the pinned messages goes during the call of the room and comes back after it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Pins in call ${stamp}`
  const roomId = await createRoom(name, `hello ${stamp}`)
  const pinnedId = await bobSays(roomId, `the agenda ${stamp}`)
  await alicePins(roomId, [pinnedId])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const band = screen.getByTestId('pinned-banner')
  await expect(band).toContainText(`the agenda ${stamp}`, { timeout: 30_000 })

  await startCall({ screen })
  await screen.getByTestId('join-call').click()
  await expect(screen.getByTestId('call-tile')).toHaveCount(1, {
    timeout: 30_000
  })
  await expect(band).toHaveCount(0)
  await expectNoAxeViolations(browser)

  await screen.getByTestId('leave-call').click()
  await expect(screen.getByTestId('call-stage')).toHaveCount(0)
  await expect(band).toContainText(`the agenda ${stamp}`)
})
