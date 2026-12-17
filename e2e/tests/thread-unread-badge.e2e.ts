// Clément, 2026-11-27: the row of a room tells the unread messages of the
// main timeline (a number) from the unread replies of the followed threads (a
// thread icon). Opening the room reads the main timeline only (D575): the
// icon stays until the thread is read. Grey for a « mentions only » room.
//
// Written, never run by hand: the e2e run nightly on main (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import {
  aliceHearsMentionsOnly,
  aliceReadsUpToLast,
  aliceSays,
  bobRoomAliceJoined,
  bobSays
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

/** A room read by alice, with a thread she wrote in, so follows. */
async function roomWithMyThread(
  name: string
): Promise<{ roomId: string; rootId: string }> {
  const roomId = await bobRoomAliceJoined(name)
  const rootId = await bobSays(roomId, `Root ${name}`)
  await aliceReadsUpToLast(roomId)
  await aliceSays(roomId, `Alice in the thread ${name}`, rootId)
  return { roomId, rootId }
}

test('a row shows a thread icon for its thread, the number for the room, and each clears once read', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Thread badge ${stamp}`
  const elsewhere = `Thread badge elsewhere ${stamp}`
  const { roomId, rootId } = await roomWithMyThread(name)
  await bobRoomAliceJoined(elsewhere)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, elsewhere)
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  const threadIcon = row.getByRole('img', { name: /thread/i })

  // A thread alone: the icon, no number
  await bobSays(roomId, `Reply ${stamp}`, rootId)
  await expect(threadIcon).toHaveCount(1, { timeout: 30_000 })
  await expect(row.getByTestId('unread-badge')).toHaveCount(0)

  // Both: the number is the main timeline alone
  await bobSays(roomId, `In the room ${stamp}`)
  await expect(row.getByText('1', { exact: true })).toHaveCount(1, {
    timeout: 30_000
  })
  await expect(threadIcon).toHaveCount(1)

  // The room read: the number goes, the thread still waits
  await openRoom({ screen }, name)
  await expect(row.getByText('1', { exact: true })).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(threadIcon).toHaveCount(1)

  // Its window, folded at the bottom right (D692), unfolded: all read
  await screen
    .getByTestId('thread-panel')
    .getByTestId('thread-minimize')
    .click()
  await expect(threadIcon).toHaveCount(0, { timeout: 30_000 })
})

test('a « mentions only » room shows the same shapes in grey, and « Mark as read » clears them', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Quiet thread badge ${stamp}`
  const { roomId, rootId } = await roomWithMyThread(name)
  await aliceHearsMentionsOnly(roomId)
  await bobSays(roomId, `Quiet reply ${stamp}`, rootId)
  await bobSays(roomId, `Quiet in the room ${stamp}`)
  await signIn({ app, browser, screen })
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('room-muted')).toBeVisible({ timeout: 30_000 })
  const threadIcon = row.getByRole('img', { name: /thread/i })
  await expect(threadIcon).toHaveCount(1, { timeout: 30_000 })
  await expect(row.getByText('1', { exact: true })).toHaveCount(1)

  // Nothing of the badges of the row is drawn in the blue of a counted room
  const colours = await browser.evaluate((roomName: string) => {
    const probe = document.createElement('span')
    document.body.append(probe)
    probe.style.backgroundColor = 'var(--twake-palette-primary-main)'
    const primary = getComputedStyle(probe).backgroundColor
    probe.remove()
    const found = [...document.querySelectorAll('[data-testid="room-row"]')]
      .find(each => each.textContent?.includes(roomName))
      ?.closest('li')
    const parts = [...(found?.querySelectorAll('[role="img"]') ?? [])].flatMap(
      image => [image, ...image.querySelectorAll('*')]
    )
    return {
      primary,
      drawn: parts.flatMap(part => {
        const style = getComputedStyle(part)
        return [style.color, style.backgroundColor, style.fill]
      })
    }
  }, name)
  expect(colours.drawn.length > 0).toBe(true)
  expect(colours.drawn.includes(colours.primary)).toBe(false)

  await row.hover()
  await screen.getByRole('button', { name: `Options for ${name}` }).click()
  await screen.getByTestId('mark-read').click()
  await expect(threadIcon).toHaveCount(0, { timeout: 30_000 })
  await expect(row.getByText('1', { exact: true })).toHaveCount(0)
})
