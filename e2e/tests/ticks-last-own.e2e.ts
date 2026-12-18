import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { aliceSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('only the newest own message shows its ticks', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Ticks last ${stamp}`
  const older = `First of mine ${stamp}`
  const newest = `Second of mine ${stamp}`
  const roomId = await createRoom(name, `Anchor ${stamp}`)
  await aliceSays(roomId, older)
  await aliceSays(roomId, newest)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const last = screen.getByTestId('message').filter({ hasText: newest })
  await expect(last.getByTestId('read-ticks')).toBeVisible({ timeout: 30_000 })
  const first = screen.getByTestId('message').filter({ hasText: older })
  await expect(first).toBeVisible()
  await expect(first.getByTestId('read-ticks')).toHaveCount(0)
})
