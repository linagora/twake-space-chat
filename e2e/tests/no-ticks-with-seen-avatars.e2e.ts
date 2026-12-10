import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { aliceSays, bobReadsUpToLast, createRoom } from './rooms'

// Need (Clément, 2026-12-10): with « Read receipts under messages » set to
// Avatars (Settings › Appearance), no own message shows a read tick, neither
// the sent one nor the read one: the avatars say who read.

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('with the avatars style, no own message shows a read tick', async fixtures => {
  const { screen, browser, app } = fixtures
  const stamp = String(Date.now())
  const name = `No ticks avatars ${stamp}`
  const older = `First of mine ${stamp}`
  const newest = `Second of mine ${stamp}`
  const roomId = await createRoom(name, `Anchor ${stamp}`)
  await aliceSays(roomId, older)
  await aliceSays(roomId, newest)
  await bobReadsUpToLast(roomId)
  await signIn(fixtures)
  await browser.evaluate(() => {
    const key = 'twake-chat.display'
    const kept = JSON.parse(localStorage.getItem(key) ?? '{}') as object
    localStorage.setItem(key, JSON.stringify({ ...kept, seenStyle: 'avatars' }))
  })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  await openRoom(fixtures, name)

  const last = screen.getByTestId('message').filter({ hasText: newest })
  await expect(last.getByTestId('seen-by')).toBeVisible({ timeout: 30_000 })
  await expect(
    screen.getByTestId('message').filter({ hasText: older })
  ).toBeVisible()
  await expect(screen.getByTestId('read-ticks')).toHaveCount(0)
})
