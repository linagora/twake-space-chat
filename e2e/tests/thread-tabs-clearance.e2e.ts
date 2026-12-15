// The folded tab of a thread window (D692) sits over the bottom right of the
// conversation: the reactions of the last own message hid under it. While a
// window is there, the end of the conversation keeps the room up to the top
// of the tabs, and a reader at the bottom stays there (Clément, 2026-11-23).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { aliceSays, bobReacts, bobRoomAliceJoined, bobSays } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the reaction of my last message stays above the folded tab of a thread', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Tabs clearance ${stamp}`
  const last = `My last word ${stamp}`
  const roomId = await bobRoomAliceJoined(room)
  // A thread alice takes part in: a reply in it folds its window down
  const rootId = await bobSays(roomId, `Tabs root ${stamp}`)
  await aliceSays(roomId, `Alice in the thread ${stamp}`, rootId)
  // Enough messages for the conversation to scroll
  for (let index = 0; index < 25; index += 1) {
    await aliceSays(roomId, `Filler ${String(index)} ${stamp}`)
  }
  const lastId = await aliceSays(roomId, last)
  await bobReacts(roomId, lastId, '👍')
  await browser.setViewport({ width: 1280, height: 720 })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)
  const mine = screen.getByTestId('message').filter({ hasText: last })
  await expect(mine.getByTestId('reaction')).toContainText('👍', {
    timeout: 30_000
  })

  // The window arrives folded while alice reads the bottom of the room
  await bobSays(roomId, `Tabs reply ${stamp}`, rootId)
  const tab = screen.getByRole('dialog', { name: 'Thread' })
  await expect(tab).toHaveAttribute('data-minimized', 'true', {
    timeout: 30_000
  })

  // The reaction ends above the top of the tab: none of it under the tab
  const gapAboveTab = async (): Promise<number> => {
    const reaction = await mine.getByTestId('reaction').boundingBox()
    const folded = await tab.boundingBox()
    if (!reaction || !folded) return Number.NEGATIVE_INFINITY
    return folded.y - (reaction.y + reaction.height)
  }
  await expect.poll(gapAboveTab, { timeout: 10_000 }).toBeGreaterThanOrEqual(0)
  // ... and no higher than needed (D785): the end of the message is at most
  // about 40 px above the tab, the composer is not counted twice (D930)
  const messageAboveTab = async (): Promise<number> => {
    const message = await mine.boundingBox()
    const folded = await tab.boundingBox()
    if (!message || !folded) return Number.POSITIVE_INFINITY
    return folded.y - (message.y + message.height)
  }
  await expect
    .poll(messageAboveTab, { timeout: 10_000 })
    .toBeLessThanOrEqual(40)
  await expect(mine.getByTestId('reaction')).toBeVisible()
  // The premise: my message, on the right, is in the column of the tab
  const reaction = (await mine.getByTestId('reaction').boundingBox())!
  const folded = (await tab.boundingBox())!
  expect(reaction.x + reaction.width).toBeGreaterThan(folded.x)
})
