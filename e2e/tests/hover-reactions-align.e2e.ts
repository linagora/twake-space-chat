import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const LONG =
  'A long message of someone, long enough to be wider than the row of the ' +
  'quick reactions, so that the bubble is the wider of the two and the row ' +
  'sits inside it, on its right edge. '.repeat(2)

test('the quick reactions hold the edge of the bubble they belong to, above it, for a short and a long message of someone else and of the user', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Hover align ${stamp}`
  const roomId = await createRoom(name, `own short ${stamp}`)
  await bobSays(roomId, `other short ${stamp}`)
  await bobSays(roomId, `other long ${stamp} ${LONG}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const cases: { text: string; edge: 'right' | 'left' }[] = [
    { text: `own short ${stamp}`, edge: 'right' },
    { text: `other short ${stamp}`, edge: 'left' },
    { text: `other long ${stamp}`, edge: 'right' }
  ]
  for (const { text, edge } of cases) {
    const message = screen.getByTestId('message').filter({ hasText: text })
    await expect(message).toBeVisible({ timeout: 30_000 })
    await browser.mouse.move(0, 0)
    await message.getByTestId('message-hover').hover()
    const row = message.getByTestId('message-hover-reactions')
    await expect(row).toBeVisible()

    const rowBox = await row.boundingBox()
    const bubbleBox = await message.getByTestId('message-bubble').boundingBox()
    if (!rowBox || !bubbleBox) throw new Error(`no box for ${text}`)
    const [rowEdge, bubbleEdge] =
      edge === 'right'
        ? [rowBox.x + rowBox.width, bubbleBox.x + bubbleBox.width]
        : [rowBox.x, bubbleBox.x + 8]
    expect(
      Math.abs(rowEdge - bubbleEdge),
      `${edge} edge of the row vs the bubble of "${text}"`
    ).toBeLessThanOrEqual(1)
    const messageBox = await message.boundingBox()
    if (!messageBox) throw new Error(`no box for the row of ${text}`)
    expect(rowBox.x + rowBox.width).toBeLessThanOrEqual(
      messageBox.x + messageBox.width + 1
    )
    if (text.startsWith('other'))
      expect(
        rowBox.x,
        `row starts left of the bubble of "${text}"`
      ).toBeGreaterThanOrEqual(bubbleBox.x - 1)
    expect(rowBox.y + rowBox.height).toBeLessThanOrEqual(bubbleBox.y + 1)

    await row.hover()
    await expect(row).toBeVisible()
    await expect(
      row.getByRole('button', { name: 'React with 👍' })
    ).toBeVisible()
  }
})
