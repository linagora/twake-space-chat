// A new direct chat says whether it is encrypted, and one in the clear is
// encrypted from its empty card, for good (D397, D203). The card itself is
// no button.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { aliceDirectRoomWithStranger, readRoomState } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a new direct chat in the clear says so and is encrypted from its card', async ({
  app,
  browser,
  screen
}) => {
  const { roomId } = await aliceDirectRoomWithStranger()
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)

  const card = screen.getByTestId('empty-conversation')
  await expect(card).toContainText('This conversation is not encrypted.', {
    timeout: 30_000
  })
  await expect(card).not.toContainText('End-to-end encrypted messages')
  // The card is no button: only its own button reacts
  await expect(
    screen.getByRole('button', { name: /Congratulations on your new chat/ })
  ).toHaveCount(0)

  await screen.getByTestId('empty-encrypt').click()
  await expect
    .poll(() => readRoomState(roomId, 'm.room.encryption', ''), {
      timeout: 30_000
    })
    .toMatchObject({ algorithm: 'm.megolm.v1.aes-sha2' })
  await expect(card).toContainText('End-to-end encrypted messages', {
    timeout: 30_000
  })
  await expect(card).not.toContainText('This conversation is not encrypted.')
  await expect(screen.getByTestId('empty-encrypt')).toHaveCount(0)
})
