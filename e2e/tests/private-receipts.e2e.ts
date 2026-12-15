// Private read receipts (DECISION.md D55): with the setting on, opening a
// room sends `m.read.private` and no `m.read`; the room still reads as read.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import {
  aliceReceiptTypes,
  aliceSendsPublicReceipts,
  createRoom
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user sends private read receipts, then public ones again', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const privateRoom = `Private ${stamp}`
  const publicRoom = `Public ${stamp}`
  const privateId = await createRoom(privateRoom, 'for your eyes only')
  const publicId = await createRoom(publicRoom, 'for everyone')
  await aliceSendsPublicReceipts()
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  const toggle = async (): Promise<void> => {
    await screen.getByTestId('open-settings').click()
    await screen.getByTestId('open-security').click()
    await screen.getByTestId('toggle-private-receipts').click()
  }

  await toggle()
  await expect(screen.getByTestId('toggle-private-receipts')).toBeChecked()
  await screen.getByTestId('nav-chat').click()
  await openRoom({ screen }, privateRoom)
  // What the server keeps: the receipts may leave the page or its shared
  // worker (D19)
  await expect
    .poll(() => aliceReceiptTypes(privateId), { timeout: 15_000 })
    .toContain('m.read.private')
  expect(await aliceReceiptTypes(privateId)).not.toContain('m.read')
  // Own private receipts count: the room is not unread any more
  await expect(
    screen
      .getByTestId('room-row')
      .filter({ has: screen.getByText(privateRoom, { exact: true }) })
      .getByTestId('unread-badge')
  ).toHaveCount(0)

  // Back to public receipts for the tests that follow
  await toggle()
  await expect(screen.getByTestId('toggle-private-receipts')).not.toBeChecked()
  await screen.getByTestId('nav-chat').click()
  await openRoom({ screen }, publicRoom)
  await expect
    .poll(() => aliceReceiptTypes(publicId), { timeout: 15_000 })
    .toContain('m.read')
})
