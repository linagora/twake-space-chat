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
  const rootId = await bobSays(roomId, `Tabs root ${stamp}`)
  await aliceSays(roomId, `Alice in the thread ${stamp}`, rootId)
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

  await bobSays(roomId, `Tabs reply ${stamp}`, rootId)
  const tab = screen.getByRole('dialog', { name: 'Thread' })
  await expect(tab).toHaveAttribute('data-minimized', 'true', {
    timeout: 30_000
  })

  const gapAboveTab = async (): Promise<number> => {
    const reaction = await mine.getByTestId('reaction').boundingBox()
    const folded = await tab.boundingBox()
    if (!reaction || !folded) return Number.NEGATIVE_INFINITY
    return folded.y - (reaction.y + reaction.height)
  }
  await expect.poll(gapAboveTab, { timeout: 10_000 }).toBeGreaterThanOrEqual(0)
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
  const reaction = (await mine.getByTestId('reaction').boundingBox())!
  const folded = (await tab.boundingBox())!
  expect(reaction.x + reaction.width).toBeGreaterThan(folded.x)
})
