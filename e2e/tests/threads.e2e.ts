import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { aliceSays, aliceThreadReceipt, bobSays, createRoom } from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user starts a thread on a message, and finds it under its room', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Threaded ${stamp}`
  const root = `Plan of the week ${stamp}`
  const reply = `First answer ${stamp}`
  await createRoom(room, root)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)

  // No thread yet: no card, the action of the message starts one
  // In the main timeline: the root shows in the thread panel too
  const message = screen
    .getByTestId('timeline')
    .first()
    .getByTestId('message')
    .filter({ hasText: root })
  await expect(message.getByTestId('thread-card')).toHaveCount(0)
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-start-thread').click()
  const panel = screen.getByTestId('thread-panel')
  await expect(panel).toContainText(root)
  // Ready to type in the window (D509)
  await expect(panel.getByTestId('composer-input')).toBeFocused()
  // Closed without a reply: no thread, no card
  await panel.getByRole('button', { name: 'Close' }).click()
  await expect(panel).toHaveCount(0)
  await expect(message.getByTestId('thread-card')).toHaveCount(0)
  await expect(
    screen.getByTestId('thread-row').filter({ hasText: root })
  ).toHaveCount(0)
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-start-thread').click()
  await expect(panel).toContainText(root)

  // The composer of a thread completes as the room's does
  await panel.getByTestId('composer-input').fill(':smi')
  await expect(panel.getByTestId('emoji-suggestions')).toBeVisible()
  await panel.getByTestId('composer-input').fill(reply)
  await panel.getByTestId('composer-send').click()
  await expect(panel).toContainText(reply)
  // A thread now: its card under the message
  await expect(message.getByTestId('thread-card')).toBeVisible({
    timeout: 30_000
  })
  // The row of the Figma (2026-11-25): « 1 comment », the avatar of the one
  // who replied, no more preview of the last reply
  await expect(
    message.getByRole('button', { name: /^1 comment\b/ })
  ).toBeVisible()
  await expect(
    message.getByTestId('thread-card').getByTestId('thread-replier')
  ).toHaveCount(1)
  await expect(message.getByTestId('thread-card')).not.toContainText(reply)

  // Not in the room list; its card opens it again
  await expect(screen.getByTestId('thread-row')).toHaveCount(0)
  await panel.getByRole('button', { name: 'Close' }).click()
  await expect(panel).toHaveCount(0)
  // No more action to start one
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await expect(screen.getByTestId('message-copy-link')).toBeVisible()
  await expect(screen.getByTestId('message-start-thread')).toHaveCount(0)
  await browser.keyboard.press('Escape')
  await message.getByTestId('thread-card').click()
  await expect(screen.getByTestId('thread-panel')).toContainText(reply)
})

test('a reply of someone else in my thread shows live, makes the room unread, and is read for good', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Thread replies ${stamp}`
  const elsewhere = `Elsewhere ${stamp}`
  const root = `Trip plan ${stamp}`
  const roomId = await createRoom(room, 'Hello')
  // Alice takes part in the thread of `root`, not in the one of bob's notes
  const rootId = await bobSays(roomId, root)
  await aliceSays(roomId, `Dates? ${stamp}`, rootId)
  const notesId = await bobSays(roomId, `Bob's notes ${stamp}`)
  await bobSays(roomId, `note 1 ${stamp}`, notesId)
  await createRoom(elsewhere, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)
  const card = screen
    .getByTestId('timeline')
    .first()
    .getByTestId('message')
    .filter({ hasText: root })
    .getByTestId('thread-card')
  const panel = screen.getByTestId('thread-panel')

  // Live in the open window
  await card.click({ timeout: 30_000 })
  const live = await bobSays(roomId, `Live ${stamp}`, rootId)
  await expect(panel).toContainText(`Live ${stamp}`, { timeout: 30_000 })
  // Shown in the window: read, as the user sees it for a moment
  await expect
    .poll(() => aliceThreadReceipt(roomId, live), { timeout: 15_000 })
    .toBe(rootId)
  await panel.getByRole('button', { name: 'Close' }).click()

  // Only her thread counts: one, not two
  await openRoom({ screen }, elsewhere)
  await bobSays(roomId, `note 2 ${stamp}`, notesId)
  const last = await bobSays(roomId, `Flights? ${stamp}`, rootId)
  const row = screen.getByTestId('room-row').filter({ hasText: room })
  // A thread alone: its icon on the row, no number
  const threadIcon = row.getByRole('img', { name: /thread/i })
  await expect(threadIcon).toHaveCount(1, { timeout: 30_000 })
  await expect(row.getByTestId('unread-badge')).toHaveCount(0)

  // The card says which thread, and the room stays unread until it is shown
  await openRoom({ screen }, room)
  await expect(card).toContainText('1 unread message', { timeout: 30_000 })
  // The pointer rests on the row, whose hover hides the badge from sight
  await expect(threadIcon).toHaveCount(1)
  await card.click()
  await expect(panel).toContainText(`Flights? ${stamp}`)
  // Read for good: the receipt of the thread is on the server, and a reload
  // keeps the room read
  await expect
    .poll(() => aliceThreadReceipt(roomId, last), { timeout: 30_000 })
    .toBe(rootId)
  await panel.getByRole('button', { name: 'Close' }).click()
  await expect(threadIcon).toHaveCount(0)
  await openRoom({ screen }, elsewhere)
  await app.open('/')
  await expect(row.getByTestId('room-preview')).toContainText(stamp, {
    timeout: 60_000
  })
  await expect(row.getByTestId('unread-badge')).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(threadIcon).toHaveCount(0)
})
