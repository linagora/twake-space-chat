// A receipt goes up to what the user was shown (DECISION.md D559): the last
// message on screen of the main timeline, and a thread only from its window.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import {
  aliceMainReceiptEvent,
  aliceSays,
  aliceThreadReceipt,
  bobSays,
  createRoom
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const MESSAGES = 40

test('a receipt goes up to the last message on screen, then follows the scroll', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const name = `On screen ${stamp}`
  const roomId = await createRoom(name, 'Before them')
  const ids: string[] = []
  for (let index = 0; index < MESSAGES; index += 1) {
    ids.push(await bobSays(roomId, `Unread ${String(index)} ${stamp}`))
  }
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await expect(screen.getByTestId('timeline')).toContainText(
    `Unread 39 ${stamp}`,
    {
      timeout: 30_000
    }
  )
  const last = ids.at(-1) ?? ''
  const row = screen.getByTestId('room-row').filter({ hasText: name })

  // Opened at its first unread: the end of the room is far below
  await expect
    .poll(
      async () => ids.includes((await aliceMainReceiptEvent(roomId)) ?? ''),
      { timeout: 15_000 }
    )
    .toBe(true)
  await new Promise(resolve => setTimeout(resolve, 1000))
  expect(await aliceThreadReceipt(roomId, last)).toBeNull()
  // The pointer rests on the row, whose hover hides the badge from sight
  await expect(row.getByTestId('unread-badge')).toHaveCount(1)

  await browser.evaluate(() => {
    const timeline = document.querySelector('[data-testid="timeline"]')
    if (timeline) timeline.scrollTop = timeline.scrollHeight
  })

  await expect
    .poll(() => aliceThreadReceipt(roomId, last), { timeout: 15_000 })
    .toBe('main')
  await expect(row.getByTestId('unread-badge')).toHaveCount(0)
})

test('a reader up in the history reads nothing of what comes below', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const name = `Scrolled up ${stamp}`
  const roomId = await createRoom(name, 'Top of the room')
  for (let index = 0; index < MESSAGES; index += 1) {
    await aliceSays(roomId, `Old ${String(index)} ${stamp}`)
  }
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await expect(screen.getByTestId('timeline')).toContainText(
    `Old 39 ${stamp}`,
    {
      timeout: 30_000
    }
  )

  await browser.evaluate(() => {
    const timeline = document.querySelector('[data-testid="timeline"]')
    if (timeline) timeline.scrollTop = 0
  })
  const below = await bobSays(roomId, `Far below ${stamp}`)
  await expect(screen.getByTestId('timeline')).toContainText(
    `Far below ${stamp}`
  )
  await new Promise(resolve => setTimeout(resolve, 3000))
  expect(await aliceThreadReceipt(roomId, below)).toBeNull()

  await browser.evaluate(() => {
    const timeline = document.querySelector('[data-testid="timeline"]')
    if (timeline) timeline.scrollTop = timeline.scrollHeight
  })
  await expect
    .poll(() => aliceThreadReceipt(roomId, below), { timeout: 15_000 })
    .toBe('main')
})
