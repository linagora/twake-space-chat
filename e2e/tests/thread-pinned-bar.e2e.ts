// The pinned bar of an expanded thread (asked in #805): only the pins of that
// thread, under its header; hidden when the thread has none or is folded.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('an expanded thread shows the bar of its own pins, and none when folded', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Thread bar ${stamp}`
  const roomId = await createRoom(room, `hello ${stamp}`)
  const rootId = await bobSays(roomId, `asking ${stamp}`)
  await bobSays(roomId, `the answer ${stamp}`, rootId)
  await bobSays(roomId, `in the room ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)

  // A room pin outside the thread never shows in it
  const outside = screen
    .getByTestId('message')
    .filter({ hasText: `in the room ${stamp}` })
  await expect(outside).toBeVisible({ timeout: 30_000 })
  await outside.getByTestId('message-hover').hover()
  await outside.getByTestId('message-more').click()
  await screen.getByTestId('message-pin').click()

  await screen
    .getByTestId('message')
    .filter({ hasText: `asking ${stamp}` })
    .getByTestId('thread-card')
    .click()
  const thread = screen.getByTestId('thread-panel')
  const reply = thread
    .getByTestId('message')
    .filter({ hasText: `the answer ${stamp}` })
  await expect(reply).toBeVisible({ timeout: 30_000 })
  // In the window: no bar of the thread
  await expect(thread.getByTestId('pinned-banner')).toHaveCount(0)
  await reply.getByTestId('message-hover').hover()
  await reply.getByTestId('message-more').click()
  await screen.getByTestId('message-pin').click()
  await expect(reply.getByTestId('message-pin-mark')).toBeVisible()
  await expect(thread.getByTestId('pinned-banner')).toHaveCount(0)

  // Expanded: the bar holds the pin of the thread, not the one of the room
  await thread.getByTestId('thread-expand').click()
  const banner = screen.getByTestId('pinned-banner')
  await expect(banner).toContainText(`the answer ${stamp}`)
  await expect(banner).not.toContainText(`in the room ${stamp}`)
  // One pin: no counter, no list button; a click goes to it (A3)
  await expect(banner).not.toContainText('1/1')
  await expect(screen.getByTestId('pinned-list')).toHaveCount(0)
  await banner.click()
  await expect(reply).toHaveAttribute('data-highlighted', 'true', {
    timeout: 30_000
  })

  // Unpinned, the bar goes
  await reply.getByTestId('message-hover').hover()
  await reply.getByTestId('message-more').click()
  await screen.getByTestId('message-pin').click()
  await expect(banner).toHaveCount(0)
})
