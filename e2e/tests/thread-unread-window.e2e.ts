// A reply in a thread the user takes part in folds the window of that thread
// down at the bottom right, with a badge of the unread replies, on whatever
// room the user is in (D3, D309, D575). A thread the user does not take part
// in shows nothing.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { aliceSays, bobRoomAliceJoined, bobSays } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a reply in a thread I take part in folds its window, with a badge, in another room', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Unread thread one ${stamp}`
  const other = `Unread thread two ${stamp}`
  const reply = `Unread reply ${stamp}`
  const roomId = await bobRoomAliceJoined(room)
  await bobRoomAliceJoined(other)
  const rootId = await bobSays(roomId, `Unread root ${stamp}`)
  // Alice writes in the thread: she takes part in it
  await aliceSays(roomId, `Alice in the thread ${stamp}`, rootId)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, other)
  await expect(screen.getByTestId('thread-panel')).toHaveCount(0)

  await bobSays(roomId, reply, rootId)

  // Folded, with one unread reply, though the user is in the other room
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  await expect(threadWindow).toHaveAttribute('data-minimized', 'true', {
    timeout: 30_000
  })
  await expect(threadWindow.getByText('1', { exact: true })).toBeVisible()

  // A click unfolds it, on the reply
  await threadWindow.getByRole('button', { name: 'Restore the thread' }).click()
  await expect(threadWindow).toHaveAttribute('data-minimized', 'false')
  await expect(threadWindow).toContainText(reply, { timeout: 30_000 })
})

test('a reply in a thread I take no part in opens no window', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Unread thread alien ${stamp}`
  const other = `Unread thread alien elsewhere ${stamp}`
  const roomId = await bobRoomAliceJoined(room)
  await bobRoomAliceJoined(other)
  const rootId = await bobSays(roomId, `Alien root ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, other)

  const reply = `Alien reply ${stamp}`
  await bobSays(roomId, reply, rootId)

  // The room itself shows the reply as unread; no window opens for it
  await expect(
    screen.getByTestId('room-row').filter({ hasText: room }).first()
  ).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('thread-panel')).toHaveCount(0)
})
